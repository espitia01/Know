import { describe, expect, it } from "vitest";
import { buildPaperAst } from "@/lib/paper/astBuilder";
import { buildPaperChunks } from "@/lib/paper/chunker";
import {
  extractPaperReferences,
  isBibliographyHeading,
  parseReferenceEntries,
  parseReferenceMetadata,
} from "@/lib/latex";
import { detectImageMimeAndExt } from "@/lib/server/ingest";
import { ApiHttpError, assertSafeDocId, hasPdfMagicHeader } from "@/lib/server/http";
import { buildLatexExport } from "@/lib/server/exports/latex";
import { buildMarkdownExport, buildPrintableHtmlExport } from "@/lib/server/exports/markdown";
import { buildPptxExport } from "@/lib/server/exports/pptx";
import { GET as healthGet } from "@/app/api/v1/health/route";

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const TINY_JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString(
  "base64"
);

describe("Figure capture & MIME detection", () => {
  it("captures markdown images, HTML <img> tags, FigureGroup sibling captions, bold/above captions, and unreferenced Datalab images", () => {
    const ast = buildPaperAst({
      page_count: 8,
      markdown: `# Deep Spectral Methods

## 1. Introduction

**Figure 1:** Overhead architecture diagram placed above the image.
![](_page_0_Figure_1.jpeg)

<img src="_page_2_Figure_2.png" alt="Ablation chart" />
*Fig. 2.* Convergence across learning rates
continued on a second caption line.

## 7. References

Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30. arXiv:1706.03762.
He, K., Zhang, X., Ren, S., & Sun, J. (2016). Deep residual learning for image recognition. Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR), 770-778. https://doi.org/10.1109/CVPR.2016.90
`,
      json: {
        block_type: "Document",
        children: [
          {
            block_type: "Page",
            page: 0,
            children: [
              {
                block_type: "FigureGroup",
                page: 0,
                children: [
                  {
                    id: "/page/0/Figure/1",
                    block_type: "Figure",
                    page: 0,
                    bbox: [50, 100, 500, 350],
                  },
                  {
                    block_type: "Caption",
                    page: 0,
                    text: "Figure 1: Overhead architecture diagram placed above the image.",
                  },
                ],
              },
            ],
          },
          {
            block_type: "Page",
            page: 4,
            children: [
              {
                id: "/page/4/Picture/3",
                block_type: "Picture",
                page: 4,
                bbox: [60, 120, 510, 420],
              },
              {
                block_type: "Caption",
                page: 4,
                text: "Figure 3: Unreferenced supplementary spectrum from Datalab JSON.",
              },
            ],
          },
        ],
      },
      images: {
        "_page_0_Figure_1.jpeg": TINY_JPEG_B64,
        "_page_2_Figure_2.png": TINY_PNG_B64,
        "_page_4_Picture_3.png": TINY_PNG_B64,
      },
    });

    expect(ast.figures).toHaveLength(3);
    expect(ast.figures[0].label).toBe("Figure 1");
    expect(ast.figures[0].page).toBe(1);
    expect(ast.figures[0].bbox).toEqual([50, 100, 500, 350]);
    expect(ast.figures[0].caption).toContain("Overhead architecture diagram");

    expect(ast.figures[1].label).toBe("Figure 2");
    expect(ast.figures[1].page).toBe(3);
    expect(ast.figures[1].caption).toContain("continued on a second caption line");

    expect(ast.figures[2].label).toBe("Figure 3");
    expect(ast.figures[2].page).toBe(5);
    expect(ast.figures[2].caption).toContain("supplementary spectrum");

    // Dotted numbered References heading + APA single-newline bibliography must both parse!
    expect(ast.references).toHaveLength(2);
    expect(ast.references[0]).toContain("Vaswani");
    expect(ast.references[1]).toContain("Deep residual learning");
  });

  it("detects true image MIME types from magic bytes (JPEG, PNG, WebP)", () => {
    expect(detectImageMimeAndExt(Buffer.from(TINY_JPEG_B64, "base64"))).toEqual({
      mimeType: "image/jpeg",
      ext: "jpg",
    });
    expect(detectImageMimeAndExt(Buffer.from(TINY_PNG_B64, "base64"))).toEqual({
      mimeType: "image/png",
      ext: "png",
    });
    const fakeWebp = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ", "latin1");
    expect(detectImageMimeAndExt(fakeWebp)).toEqual({
      mimeType: "image/webp",
      ext: "webp",
    });
  });
});

describe("Bibliography identification & metadata parsing", () => {
  it("recognizes numbered, dotted, Roman numeral, and bold bibliography headings", () => {
    expect(isBibliographyHeading("References")).toBe(true);
    expect(isBibliographyHeading("7. References")).toBe(true);
    expect(isBibliographyHeading("VI. References and Notes")).toBe(true);
    expect(isBibliographyHeading("A. Bibliography")).toBe(true);
    expect(isBibliographyHeading("**Works Cited**")).toBe(true);
    expect(isBibliographyHeading("Introduction")).toBe(false);
  });

  it("extracts references from bold-only markdown sections without # headings and stops before Appendix", () => {
    const refs = extractPaperReferences({
      references: [],
      sections: [{ title: "Conclusion", markdown: "Summary text" }],
      fullMarkdown: `# Paper Title

Some body text.

**References**

[1] Kingma, D. P., & Welling, M. (2014). Auto-Encoding Variational Bayes. ICLR 2014. arXiv:1312.6114.
[2] Goodfellow, I. et al. (2014). Generative Adversarial Nets. NeurIPS 2014.

## Appendix A Proofs

Theorem A.1 proof text here.
`,
    });
    expect(refs).toHaveLength(2);
    expect(refs[0]).toContain("Kingma");
    expect(refs[1]).toContain("Generative Adversarial Nets");
  });

  it("parses inline collapsed bracketed references and extracts DOI, arXiv, URL, and year", () => {
    const entries = parseReferenceEntries(
      "[1] Ho, J., Jain, A., & Abbeel, P. Denoising Diffusion Probabilistic Models. NeurIPS 2020. arXiv:2006.11239. [2] Song, Y. et al. Score-Based Generative Modeling through SDEs. ICLR 2021. doi:10.48550/arXiv.2011.13456."
    );
    expect(entries).toHaveLength(2);

    const meta1 = parseReferenceMetadata(entries[0]);
    expect(meta1.arxivId).toBe("2006.11239");
    expect(meta1.year).toBe("2020");

    const meta2 = parseReferenceMetadata(entries[1]);
    expect(meta2.doi).toBe("10.48550/arXiv.2011.13456");
    expect(meta2.year).toBe("2021");
  });
});

describe("Security, Scalability & Enriched Exports", () => {
  it("validates safe Firestore document IDs and PDF magic headers", () => {
    expect(assertSafeDocId("pap_abc123_XYZ", "paperId")).toBe("pap_abc123_XYZ");
    expect(() => assertSafeDocId("../users/admin", "paperId")).toThrow(ApiHttpError);
    expect(() => assertSafeDocId("a/b", "paperId")).toThrow(ApiHttpError);
    expect(() => assertSafeDocId("", "paperId")).toThrow(ApiHttpError);

    expect(hasPdfMagicHeader(Buffer.from("%PDF-1.7\n1 0 obj"))).toBe(true);
    expect(hasPdfMagicHeader(Buffer.from("<html><script>alert(1)</script></html>"))).toBe(false);
    expect(hasPdfMagicHeader(Buffer.from("MZ\x90\x00"))).toBe(false);
  });

  it("does not leak internal model IDs or Firestore database IDs from /api/v1/health", async () => {
    const res = await healthGet();
    const payload = (await res.json()) as Record<string, unknown>;
    expect(payload.ok).toBe(true);
    expect(payload).not.toHaveProperty("models");
    expect(payload).not.toHaveProperty("databaseId");
  });

  it("embeds figures and renders enriched analysis fields cleanly across MD, HTML, LaTeX, and PPTX", async () => {
    const ast = buildPaperAst({
      page_count: 4,
      markdown: `# Scalable Spectral Attention\n\n## 1 Method\n\n$$y = \\alpha x \\pm \\beta \\tag{1}$$\n`,
    });
    const bundle = {
      ast,
      summary: {
        oneLiner: "Reduces attention complexity from $O(N^2)$ to $O(N \\log N)$.",
        contributions: ["Introduces FFT-based kernel mixing with provable error bounds."],
        problemStatement: [{ type: "prose" as const, text: "Quadratic cost bottlenecks long-context models." }],
        coreMethod: [{ type: "prose" as const, text: "Applies spectral projections with decay $\\alpha$." }],
        experimentalSetup: [{ type: "prose" as const, text: "Evaluated on Long Range Arena (LRA) and WikiText-103." }],
        keyResults: [{ type: "prose" as const, text: "Achieves 4.2× speedup with ≤0.1 perplexity drop." }],
        limitations: ["Requires power-of-two padding for peak FFT throughput."],
        openQuestions: ["Can adaptive wavelets outperform fixed Fourier bases?"],
        keyTakeaways: ["Spectral mixing scales cleanly.", "Preserves long-range recall."],
        citations: [],
      },
      preReading: {
        difficulty: "advanced" as const,
        estimatedMinutes: 45,
        overview: "This paper bridges harmonic analysis and transformer sequence modeling.",
        prerequisites: [
          { topic: "Discrete Fourier Transform", whyItMatters: "Core mixing layer", quickPrimer: "Maps sequence $x$ to frequency domain $\\hat{x}$." },
        ],
        keyNotation: [{ symbolTex: "\\mathcal{F}", meaning: "Discrete Fourier transform operator" }],
        readingRoadmap: [{ sectionLabel: "Section 1: Method", sectionId: "sec-1", focus: "Read Eq. (1) carefully." }],
      },
      assumptions: {
        explicitAssumptions: [{ statement: "Inputs are bounded in $\\ell_2$ norm.", impactIfViolated: "Spectral bound loosens." }],
        implicitAssumptions: [{ statement: "Sequence length is stationary.", reasoning: "Fixed frequency grid.", severity: "medium" as const }],
        methodologicalLimits: ["Only tested up to 32k context length."],
        reproducibilityNotes: "Hyperparameters are reported in Table 2; code link is omitted.",
      },
      figureAnalyses: [
        {
          id: "fig-1",
          label: "Figure 1",
          page: 2,
          caption: "Throughput scaling vs sequence length.",
          imageDataUri: `data:image/png;base64,${TINY_PNG_B64}`,
          takeaway: "Linearithmic scaling surpasses standard attention beyond 4k tokens.",
          variables: ["Sequence length N", "Tokens/sec"],
        },
      ],
      references: ["Cooley, J. W., & Tukey, J. W. (1965). An algorithm for the machine calculation of complex Fourier series."],
      notes: [],
      highlights: [],
    };

    const md = buildMarkdownExport(bundle);
    expect(md).toContain("---\ntitle:");
    expect(md).toContain("### Core Contributions");
    expect(md).toContain("### Experimental Setup");
    expect(md).toContain("| Symbol | Meaning |");

    const html = buildPrintableHtmlExport(bundle);
    expect(html).toContain("Know Study Monograph");
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("Reading Roadmap");
    expect(html).toContain("Reproducibility Assessment");

    const tex = buildLatexExport(bundle);
    expect(tex).toContain("\\usepackage{booktabs}");
    expect(tex).toContain("\\subsection{Reading Roadmap}");
    expect(tex).toContain("\\subsection{Methodological Limits}");
    expect(tex).toContain("$\\times$");
    expect(tex).toContain("$\\le$");

    const pptx = await buildPptxExport(bundle);
    expect(Buffer.isBuffer(pptx)).toBe(true);
    expect(pptx.byteLength).toBeGreaterThan(15_000);
    expect(pptx.subarray(0, 2).toString("utf8")).toBe("PK");
  });

  it("parses and chunks a large 200-section manuscript rapidly without latency spikes", () => {
    const bigSections = Array.from(
      { length: 200 },
      (_, i) =>
        `## ${i + 1}. Section Title ${i + 1}\n\n` +
        `This section analyzes convergence property Eq. (${i + 1}) and references Figure ${i + 1}. `.repeat(15) +
        `\n\n$$x_{${i + 1}} = \\sum_{k=1}^{n} w_k \\phi_k(t) \\tag{${i + 1}}$$\n`
    ).join("\n");

    const start = performance.now();
    const ast = buildPaperAst({ page_count: 200, markdown: `# Massive Thesis\n\n${bigSections}` });
    const chunks = buildPaperChunks(ast);
    const elapsedMs = performance.now() - start;

    expect(ast.sections.length).toBeGreaterThanOrEqual(200);
    expect(ast.equations.length).toBe(200);
    expect(chunks.length).toBeGreaterThan(100);
    expect(elapsedMs).toBeLessThan(1500);
  });
});
