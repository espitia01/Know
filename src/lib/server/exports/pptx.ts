import PptxGenJS from "pptxgenjs";
import { normalizeMathDelimiters } from "@/lib/latex";
import { blocksToPlainText, type ExportBundleInput } from "@/lib/server/exports/types";

const BG_COLOR = "FAF9F5";
const TEXT_DARK = "1E1C1A";
const TEXT_MUTED = "5C5852";
const ACCENT = "2F5D62";

function cleanSlideText(text: string): string {
  return normalizeMathDelimiters(text || "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$\n]+?)\$/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(text: string, maxLen: number): string {
  const clean = cleanSlideText(text);
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Generates a clean widescreen 16:9 PowerPoint (.pptx) seminar deck directly in
 * TypeScript using pptxgenjs, consistently mirroring every populated Analysis Pane tab.
 */
export async function buildPptxExport(input: ExportBundleInput): Promise<Buffer> {
  const {
    ast,
    summary,
    preReading,
    assumptions,
    exercise,
    selectionThreads = [],
    qaTurns = [],
    figureAnalyses = [],
    references = [],
    notes,
    highlights,
  } = input;

  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "Know Academic Reader";
  pptx.title = ast.frontMatter.title;

  const addHeader = (slide: PptxGenJS.Slide, title: string, subtitle?: string) => {
    slide.background = { color: BG_COLOR };
    slide.addText(title, {
      x: 0.6,
      y: 0.4,
      w: 12.1,
      h: 0.6,
      fontSize: 24,
      bold: true,
      color: TEXT_DARK,
      fontFace: "Helvetica",
    });
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.6,
        y: 0.98,
        w: 12.1,
        h: 0.35,
        fontSize: 12,
        color: ACCENT,
        fontFace: "Helvetica",
      });
    }
    slide.addShape(pptx.ShapeType.line, {
      x: 0.6,
      y: 1.38,
      w: 12.1,
      h: 0,
      line: { color: "DEDAD2", width: 1 },
    });
  };

  // Slide 1: Title
  const s1 = pptx.addSlide();
  s1.background = { color: BG_COLOR };
  s1.addText("KNOW STUDY DECK", {
    x: 0.8,
    y: 1.4,
    w: 11.7,
    h: 0.4,
    fontSize: 11,
    bold: true,
    color: ACCENT,
    charSpacing: 3,
  });
  s1.addText(truncate(ast.frontMatter.title, 180), {
    x: 0.8,
    y: 1.9,
    w: 11.7,
    h: 1.8,
    fontSize: 32,
    bold: true,
    color: TEXT_DARK,
    valign: "top",
  });
  const authorsText =
    ast.frontMatter.authors.length > 0
      ? ast.frontMatter.authors.map((a) => a.name).join(", ")
      : "";
  const venueLine = [ast.frontMatter.venue, ast.frontMatter.year, ast.frontMatter.doi]
    .filter(Boolean)
    .join(" • ");
  if (authorsText) {
    s1.addText(truncate(authorsText, 220), {
      x: 0.8,
      y: 4.1,
      w: 11.7,
      h: 0.8,
      fontSize: 15,
      color: TEXT_MUTED,
    });
  }
  if (venueLine) {
    s1.addText(venueLine, {
      x: 0.8,
      y: 5.1,
      w: 11.7,
      h: 0.4,
      fontSize: 12,
      color: ACCENT,
    });
  }

  // Slide 2: Overview / Problem Statement
  const s2 = pptx.addSlide();
  addHeader(
    s2,
    "Core Contribution & Problem",
    `${ast.pageCount} pages • ${ast.sections.length} sections`
  );
  const lead = summary?.oneLiner || ast.frontMatter.abstract || "Paper overview";
  s2.addText(truncate(lead, 420), {
    x: 0.6,
    y: 1.65,
    w: 12.1,
    h: 1.4,
    fontSize: 16,
    bold: true,
    color: TEXT_DARK,
  });
  if (summary?.problemStatement?.length) {
    s2.addText(truncate(blocksToPlainText(summary.problemStatement), 900), {
      x: 0.6,
      y: 3.2,
      w: 12.1,
      h: 3.6,
      fontSize: 13.5,
      color: TEXT_MUTED,
      valign: "top",
    });
  }

  // Slide 3: Methodology & Key Equations
  const s3 = pptx.addSlide();
  addHeader(s3, "Methodology & Key Equations");
  const methodText = summary?.coreMethod?.length
    ? blocksToPlainText(summary.coreMethod)
    : ast.sections
        .filter((s) => /method|approach|model|theory/i.test(s.title))
        .map((s) => `${s.title}: ${s.markdown.slice(0, 350)}`)
        .join("\n\n") || "See manuscript methodology sections.";
  s3.addText(truncate(methodText, 950), {
    x: 0.6,
    y: 1.65,
    w: 7.4,
    h: 5.1,
    fontSize: 13,
    color: TEXT_DARK,
    valign: "top",
  });

  const eqSummary =
    ast.equations.length > 0
      ? ast.equations
          .slice(0, 5)
          .map((e) => `${e.label} (p.${e.page}):\n${truncate(e.tex, 120)}`)
          .join("\n\n")
      : "No numbered display equations extracted.";
  s3.addText(eqSummary, {
    x: 8.3,
    y: 1.65,
    w: 4.4,
    h: 5.1,
    fontSize: 11,
    fontFace: "Courier New",
    color: ACCENT,
    fill: { color: "F2EFE9" },
    margin: 10,
    valign: "top",
  });

  // Slide 4: Key Results & Takeaways (Summary tab)
  if (summary) {
    const s4 = pptx.addSlide();
    addHeader(s4, "Key Results & Takeaways");
    if (summary.keyResults.length > 0) {
      s4.addText(truncate(blocksToPlainText(summary.keyResults), 750), {
        x: 0.6,
        y: 1.65,
        w: 6.2,
        h: 5.0,
        fontSize: 13,
        color: TEXT_DARK,
        valign: "top",
      });
    }
    const bullets = summary.keyTakeaways.slice(0, 6).map((t) => ({
      text: truncate(t, 180),
      options: { bullet: true, breakLine: true },
    }));
    if (bullets.length > 0) {
      s4.addText(bullets, {
        x: 7.1,
        y: 1.65,
        w: 5.6,
        h: 5.0,
        fontSize: 13,
        color: TEXT_MUTED,
        valign: "top",
      });
    }
  }

  // Pre-Reading Prep Slide (Prepare tab)
  if (preReading && preReading.prerequisites.length > 0) {
    const slide = pptx.addSlide();
    addHeader(
      slide,
      "Pre-Reading Prep & Prerequisites",
      `${preReading.difficulty} • ~${preReading.estimatedMinutes} min read`
    );
    const items = preReading.prerequisites.slice(0, 5).map((p) => ({
      text: `${p.topic}: ${truncate(p.quickPrimer, 170)}`,
      options: { bullet: true, breakLine: true },
    }));
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Assumptions Audit Slide (Assumptions tab)
  if (
    assumptions &&
    (assumptions.explicitAssumptions.length > 0 || assumptions.implicitAssumptions.length > 0)
  ) {
    const slide = pptx.addSlide();
    addHeader(slide, "Assumptions Audit");
    const items = [
      ...assumptions.explicitAssumptions
        .slice(0, 3)
        .map((a) => `Explicit: ${truncate(a.statement, 160)}`),
      ...assumptions.implicitAssumptions
        .slice(0, 3)
        .map((a) => `Implicit (${a.severity}): ${truncate(a.statement, 160)}`),
    ].map((text) => ({ text, options: { bullet: true, breakLine: true } }));
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Selection Explanations & Derivations Slide (Selection tab)
  if (selectionThreads.length > 0) {
    const slide = pptx.addSlide();
    addHeader(
      slide,
      "Highlighted Explanations & Derivations",
      `${selectionThreads.length} analyzed passage${selectionThreads.length === 1 ? "" : "s"}`
    );
    const items = selectionThreads.slice(0, 4).map((sel) => {
      const answerSnippet = sel.turns[0] ? truncate(blocksToPlainText(sel.turns[0].blocks), 170) : "";
      return {
        text: `${truncate(sel.title, 70)} — ${answerSnippet}`,
        options: { bullet: true, breakLine: true },
      };
    });
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Paper Q&A Slide (Q&A tab)
  if (qaTurns.length > 0) {
    const slide = pptx.addSlide();
    addHeader(slide, "Key Q&A Insights");
    const items = qaTurns.slice(0, 4).map((turn) => ({
      text: `Q: ${truncate(turn.q, 90)} → ${truncate(blocksToPlainText(turn.blocks), 150)}`,
      options: { bullet: true, breakLine: true },
    }));
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Figures Slide (Figures tab)
  if (figureAnalyses.length > 0 || ast.figures.length > 0) {
    const slide = pptx.addSlide();
    const source =
      figureAnalyses.length > 0
        ? figureAnalyses.map((f) => ({
            label: f.label,
            page: f.page,
            summary: f.takeaway || f.visionSummary || f.caption,
          }))
        : ast.figures.map((f) => ({
            label: f.label,
            page: f.page,
            summary: f.visionSummary || f.caption,
          }));
    addHeader(slide, "Key Figures & Visual Takeaways", `${source.length} figures`);
    const figLines = source.slice(0, 6).map((f) => ({
      text: `${f.label} (p.${f.page}): ${truncate(f.summary, 180)}`,
      options: { bullet: true, breakLine: true },
    }));
    slide.addText(figLines, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Practice Derivation Slide (Practice tab)
  if (exercise) {
    const slide = pptx.addSlide();
    addHeader(slide, `Derivation Practice: ${truncate(exercise.title, 55)}`);
    const items = [
      { text: `Goal: ${truncate(exercise.goal, 180)}`, options: { bullet: true, breakLine: true } },
      ...(exercise.steps ?? []).slice(0, 4).map((st) => ({
        text: `Step ${st.stepNumber}: ${truncate(st.prompt, 150)}`,
        options: { bullet: true, breakLine: true },
      })),
    ];
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Notes & Highlights Slide (Notes tab)
  if (notes.length > 0 || highlights.length > 0) {
    const slide = pptx.addSlide();
    addHeader(slide, "Study Notes & Highlights");
    const items = [
      ...notes.slice(0, 3).map((n) => `${n.title}: ${truncate(n.content, 160)}`),
      ...highlights.slice(0, 3).map((h) => `(p.${h.page}) "${truncate(h.quote, 150)}"`),
    ].map((text) => ({ text, options: { bullet: true, breakLine: true } }));
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 13,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // References Slide (References tab)
  if (references.length > 0) {
    const slide = pptx.addSlide();
    addHeader(slide, "Key References Cited", `${references.length} total references`);
    const items = references.slice(0, 6).map((r, i) => ({
      text: `[${i + 1}] ${truncate(r, 175)}`,
      options: { bullet: false, breakLine: true },
    }));
    slide.addText(items, {
      x: 0.6,
      y: 1.65,
      w: 12.1,
      h: 5.0,
      fontSize: 11.5,
      color: TEXT_MUTED,
      valign: "top",
    });
  }

  const out = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  return Buffer.from(out);
}
