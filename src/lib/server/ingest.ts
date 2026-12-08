import { FieldValue } from "firebase-admin/firestore";
import { generateText, Output } from "ai";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { buildPaperAst, type DatalabConvertOutput } from "@/lib/paper/astBuilder";
import { generateBibtex } from "@/lib/paper/bibtex";
import { buildPaperChunks } from "@/lib/paper/chunker";
import { convertPdfWithDatalab } from "@/lib/paper/datalab";
import { getLanguageModel, embedDocuments } from "@/lib/server/ai/models";
import { paperEnrichmentSchema } from "@/lib/server/ai/schemas";
import { invalidateAstCache } from "@/lib/server/context/loader";

function decodeBase64Image(raw: string): Buffer {
  const clean = raw.includes(",") ? raw.split(",", 2)[1] : raw;
  return Buffer.from(clean.trim(), "base64");
}

/**
 * Full paper ingestion pipeline:
 * 1. Datalab Marker fast-mode OCR (`use_llm: false`) -> markdown + JSON + cropped figures
 * 2. Build Canonical PaperAST & upload figures + ast.json + paper.md to Firebase Storage
 * 3. Fast front-matter & notation glossary extraction (`qwen3.8-flash`)
 * 4. Section-aware chunking + Alibaba `text-embedding-v4` indexing into Firestore
 * 5. Mark paper `ready` (figure vision enrichment stays lazy on demand!)
 */
export async function runPaperIngestion(params: {
  paperId: string;
  uid: string;
  pdfStoragePath: string;
  fallbackTitle: string;
  overrideDatalabOutput?: DatalabConvertOutput;
  skipEmbeddings?: boolean;
  skipEnrichment?: boolean;
}): Promise<void> {
  const db = getAdminDb();
  const bucket = getAdminStorage().bucket();
  const paperRef = db.collection("papers").doc(params.paperId);

  try {
    await paperRef.update({
      status: "parsing",
      statusMessage: "Running academic OCR and extracting equations & figures…",
      error: null,
      updatedAt: FieldValue.serverTimestamp(),
    });

    let datalabOutput: DatalabConvertOutput;
    if (params.overrideDatalabOutput) {
      datalabOutput = params.overrideDatalabOutput;
    } else {
      const [pdfBytes] = await bucket.file(params.pdfStoragePath).download();
      datalabOutput = await convertPdfWithDatalab(pdfBytes, {
        filename: `${params.fallbackTitle || params.paperId}.pdf`,
        useLlm: false,
      });
    }

    const ast = buildPaperAst(datalabOutput, {
      fallbackTitle: params.fallbackTitle,
      paperId: params.paperId,
    });

    // Optional fast front-matter + notation glossary enrichment via OpenRouter
    if (!params.skipEnrichment && process.env.OPENROUTER_API_KEY) {
      try {
        const { model } = getLanguageModel("fast");
        const openingText = ast.fullMarkdown.slice(0, 14_000);
        const result = await generateText({
          model,
          output: Output.object({ schema: paperEnrichmentSchema }),
          maxOutputTokens: 2048,
          providerOptions: {
            openrouter: {
              reasoning: { enabled: false },
            },
          },
          prompt: [
            "Extract clean bibliographic front matter (title, authors, venue, year, doi, abstract) and up to 20 key mathematical notation symbols & their definitions from this academic paper excerpt.",
            "Return concise, accurate fields only. Do not invent missing metadata.",
            "",
            openingText,
          ].join("\n"),
        });
        const enriched = result.output;
        if (enriched) {
          if (enriched.title && enriched.title.length > 3) {
            ast.frontMatter.title = enriched.title;
          }
          if (enriched.authors.length > 0) {
            ast.frontMatter.authors = enriched.authors;
          }
          if (enriched.venue) ast.frontMatter.venue = enriched.venue;
          if (enriched.year) ast.frontMatter.year = enriched.year;
          if (enriched.doi) ast.frontMatter.doi = enriched.doi;
          if (enriched.abstract) ast.frontMatter.abstract = enriched.abstract;
          if (enriched.glossary.length > 0) {
            ast.glossary = enriched.glossary;
          }
          ast.bibtex = generateBibtex(ast.frontMatter);
        }
      } catch (enrichErr) {
        console.warn("[ingest] front-matter enrichment skipped:", enrichErr);
      }
    }

    // Upload extracted figures to Firebase Storage & rewrite markdown image links
    const images = datalabOutput.images || {};
    let rewrittenMarkdown = ast.fullMarkdown;
    const figureDocsBatch = db.batch();

    for (const fig of ast.figures) {
      const rawB64 = images[fig.imageKey];
      const figPath = `users/${params.uid}/papers/${params.paperId}/figures/${fig.id}.png`;
      if (rawB64) {
        try {
          const imgBuf = decodeBase64Image(rawB64);
          await bucket.file(figPath).save(imgBuf, {
            contentType: "image/png",
            resumable: false,
          });
          fig.storagePath = figPath;
        } catch (imgErr) {
          console.warn(`[ingest] failed saving figure ${fig.id}:`, imgErr);
        }
      }

      // Rewrite relative markdown image refs to stable internal figure tokens
      rewrittenMarkdown = rewrittenMarkdown
        .replaceAll(`](./${fig.imageKey})`, `](know-figure://${fig.id})`)
        .replaceAll(`](${fig.imageKey})`, `](know-figure://${fig.id})`);

      figureDocsBatch.set(paperRef.collection("figures").doc(fig.id), {
        uid: params.uid,
        figureNumber: fig.figureNumber,
        label: fig.label,
        page: fig.page,
        bbox: fig.bbox,
        caption: fig.caption,
        storagePath: fig.storagePath ?? null,
        visionStatus: "idle",
        visionSummary: null,
        variables: [],
        takeaway: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    ast.fullMarkdown = rewrittenMarkdown;
    await figureDocsBatch.commit();

    // Save PaperAST JSON and clean Markdown to Firebase Storage
    const astStoragePath = `users/${params.uid}/papers/${params.paperId}/ast.json`;
    const markdownStoragePath = `users/${params.uid}/papers/${params.paperId}/paper.md`;
    await Promise.all([
      bucket.file(astStoragePath).save(Buffer.from(JSON.stringify(ast), "utf8"), {
        contentType: "application/json",
        resumable: false,
      }),
      bucket.file(markdownStoragePath).save(Buffer.from(ast.fullMarkdown, "utf8"), {
        contentType: "text/markdown; charset=utf-8",
        resumable: false,
      }),
    ]);

    // Section-aware chunking + vector embedding indexing
    await paperRef.update({
      status: "indexing",
      statusMessage: "Indexing sections and cross-references…",
      updatedAt: FieldValue.serverTimestamp(),
    });

    const chunks = buildPaperChunks(ast);
    let embeddings: number[][] | null = null;
    if (!params.skipEmbeddings && chunks.length > 0 && process.env.OPENROUTER_API_KEY) {
      try {
        embeddings = await embedDocuments(chunks.map((c) => c.text));
      } catch (embedErr) {
        console.warn("[ingest] vector embedding skipped:", embedErr);
      }
    }

    // Write chunks in batches of 200
    for (let i = 0; i < chunks.length; i += 200) {
      const slice = chunks.slice(i, i + 200);
      const batch = db.batch();
      for (let j = 0; j < slice.length; j++) {
        const chunk = slice[j];
        const vec = embeddings?.[i + j];
        batch.set(paperRef.collection("chunks").doc(`chunk_${chunk.chunkIndex}`), {
          uid: params.uid,
          paperId: params.paperId,
          chunkIndex: chunk.chunkIndex,
          sectionId: chunk.sectionId,
          sectionTitle: chunk.sectionTitle,
          pageStart: chunk.pageStart,
          pageEnd: chunk.pageEnd,
          text: chunk.text,
          equationRefs: chunk.equationRefs,
          figureRefs: chunk.figureRefs,
          ...(vec ? { embedding: FieldValue.vector(vec) } : {}),
        });
      }
      await batch.commit();
    }

    await paperRef.update({
      title: ast.frontMatter.title,
      authors: ast.frontMatter.authors,
      venue: ast.frontMatter.venue ?? null,
      year: ast.frontMatter.year ?? null,
      doi: ast.frontMatter.doi ?? null,
      abstract: ast.frontMatter.abstract ?? null,
      bibtex: ast.bibtex,
      pageCount: ast.pageCount,
      tokenCount: ast.tokenCount,
      astStoragePath,
      markdownStoragePath,
      stats: {
        sectionCount: ast.sections.length,
        figureCount: ast.figures.length,
        equationCount: ast.equations.length,
        tableCount: ast.tables.length,
      },
      status: "ready",
      statusMessage: "Ready to study",
      error: null,
      updatedAt: FieldValue.serverTimestamp(),
    });

    invalidateAstCache(params.paperId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Paper processing failed.";
    await paperRef.update({
      status: "failed",
      statusMessage: "Processing failed",
      error: message.slice(0, 500),
      updatedAt: FieldValue.serverTimestamp(),
    });
    throw err;
  }
}
