import PptxGenJS from "pptxgenjs";
import { normalizeMathDelimiters } from "@/lib/latex";
import { blocksToPlainText, type ExportBundleInput } from "@/lib/server/exports/types";

const BG_COLOR = "FAF9F5";
const CARD_BG = "FFFFFF";
const CARD_ALT = "F3F1EB";
const BORDER_COLOR = "E2DDD3";
const TEXT_DARK = "1E1C1A";
const TEXT_MUTED = "5C5852";
const ACCENT = "2F5D62";
const ACCENT_SOFT = "EDF4F5";
const WARN_BG = "FDF8EB";
const WARN_BORDER = "E5CF97";

const LATEX_PRETTY_MAP: Array<[RegExp, string]> = [
  [/\\alpha\b/g, "α"],
  [/\\beta\b/g, "β"],
  [/\\gamma\b/g, "γ"],
  [/\\delta\b/g, "δ"],
  [/\\Delta\b/g, "Δ"],
  [/\\epsilon\b|\\varepsilon\b/g, "ε"],
  [/\\theta\b/g, "θ"],
  [/\\lambda\b/g, "λ"],
  [/\\mu\b/g, "μ"],
  [/\\pi\b/g, "π"],
  [/\\sigma\b/g, "σ"],
  [/\\Sigma\b/g, "Σ"],
  [/\\omega\b/g, "ω"],
  [/\\Omega\b/g, "Ω"],
  [/\\nabla\b/g, "∇"],
  [/\\partial\b/g, "∂"],
  [/\\sum\b/g, "∑"],
  [/\\prod\b/g, "∏"],
  [/\\int\b/g, "∫"],
  [/\\infty\b/g, "∞"],
  [/\\pm\b/g, "±"],
  [/\\times\b/g, "×"],
  [/\\cdot\b/g, "·"],
  [/\\le\b|\\leq\b/g, "≤"],
  [/\\ge\b|\\geq\b/g, "≥"],
  [/\\neq\b|\\ne\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\to\b|\\rightarrow\b/g, "→"],
  [/\\leftarrow\b/g, "←"],
  [/\\in\b/g, "∈"],
  [/\\subset\b/g, "⊂"],
  [/\\sqrt\{([^}]+)\}/g, "√($1)"],
  [/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1)/($2)"],
  [/\\text\{([^}]+)\}|\\mathrm\{([^}]+)\}|\\operatorname\{([^}]+)\}/g, "$1$2$3"],
  [/\\left|\\right/g, ""],
];

function cleanSlideText(text: string): string {
  let out = normalizeMathDelimiters(text || "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$\n]+?)\$/g, "$1");
  for (const [re, rep] of LATEX_PRETTY_MAP) {
    out = out.replace(re, rep);
  }
  return out.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

function truncate(text: string, maxLen: number): string {
  const clean = cleanSlideText(text);
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

function isValidImageDataUri(uri?: string): boolean {
  return Boolean(uri && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(uri));
}

/**
 * Generates an executive-grade widescreen 16:9 academic PowerPoint (.pptx) seminar deck
 * directly in TypeScript via pptxgenjs, complete with editorial cards, pretty Unicode math,
 * embedded cropped figure images, slide footers, and every populated Analysis Pane section.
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
  pptx.author = "Know Academic Reading Studio";
  pptx.title = ast.frontMatter.title;

  const shortTitle = truncate(ast.frontMatter.title, 72);
  let slideCount = 0;
  const contentSlides: Array<{ slide: PptxGenJS.Slide; num: number }> = [];

  const createStyledSlide = (title: string, subtitle?: string) => {
    slideCount += 1;
    const slide = pptx.addSlide();
    slide.background = { color: BG_COLOR };

    // Subtle left editorial accent bar
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 0.12,
      h: 7.5,
      fill: { color: ACCENT },
      line: { color: ACCENT, width: 0 },
    });

    slide.addText(title, {
      x: 0.65,
      y: 0.36,
      w: 12.0,
      h: 0.55,
      fontSize: 23,
      bold: true,
      color: TEXT_DARK,
      fontFace: "Helvetica",
    });

    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.65,
        y: 0.92,
        w: 12.0,
        h: 0.32,
        fontSize: 11.5,
        color: ACCENT,
        fontFace: "Helvetica",
      });
    }

    slide.addShape(pptx.ShapeType.line, {
      x: 0.65,
      y: 1.32,
      w: 12.0,
      h: 0,
      line: { color: BORDER_COLOR, width: 1 },
    });

    contentSlides.push({ slide, num: slideCount });
    return slide;
  };

  const addCard = (
    slide: PptxGenJS.Slide,
    opts: { x: number; y: number; w: number; h: number; fill?: string; border?: string }
  ) => {
    slide.addShape(pptx.ShapeType.roundRect, {
      x: opts.x,
      y: opts.y,
      w: opts.w,
      h: opts.h,
      rectRadius: 0.08,
      fill: { color: opts.fill ?? CARD_BG },
      line: { color: opts.border ?? BORDER_COLOR, width: 1 },
    });
  };

  // Slide 1: Cover Slide
  slideCount += 1;
  const s1 = pptx.addSlide();
  s1.background = { color: BG_COLOR };
  s1.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.22,
    h: 7.5,
    fill: { color: ACCENT },
    line: { color: ACCENT, width: 0 },
  });
  s1.addText("KNOW SEMINAR DECK", {
    x: 0.9,
    y: 1.15,
    w: 11.4,
    h: 0.35,
    fontSize: 11,
    bold: true,
    color: ACCENT,
    charSpacing: 3.5,
    fontFace: "Helvetica",
  });
  s1.addText(truncate(ast.frontMatter.title, 180), {
    x: 0.9,
    y: 1.65,
    w: 11.4,
    h: 2.0,
    fontSize: 32,
    bold: true,
    color: TEXT_DARK,
    valign: "top",
    fontFace: "Helvetica",
  });
  const authorsText =
    ast.frontMatter.authors.length > 0
      ? ast.frontMatter.authors.map((a) => a.name).join(", ")
      : "";
  const venueLine = [ast.frontMatter.venue, ast.frontMatter.year, ast.frontMatter.doi]
    .filter(Boolean)
    .join("  •  ");
  if (authorsText) {
    s1.addText(truncate(authorsText, 240), {
      x: 0.9,
      y: 4.05,
      w: 11.4,
      h: 0.85,
      fontSize: 14.5,
      color: TEXT_MUTED,
      fontFace: "Helvetica",
    });
  }
  if (venueLine) {
    s1.addText(venueLine, {
      x: 0.9,
      y: 5.05,
      w: 11.4,
      h: 0.4,
      fontSize: 12,
      color: ACCENT,
      fontFace: "Helvetica",
    });
  }

  // Cover metadata pills bar
  const statText = `${ast.pageCount} pages   ·   ${ast.sections.length} sections   ·   ${ast.equations.length} equations   ·   ${ast.figures.length} figures`;
  addCard(s1, { x: 0.9, y: 6.1, w: 11.4, h: 0.65, fill: CARD_ALT });
  s1.addText(statText, {
    x: 1.15,
    y: 6.23,
    w: 10.9,
    h: 0.4,
    fontSize: 11,
    color: TEXT_MUTED,
    fontFace: "Courier New",
  });

  // Slide 2: Overview, Problem & Core Contributions
  const s2 = createStyledSlide(
    "Core Contribution & Problem",
    `${ast.pageCount} pages  •  ${ast.sections.length} sections`
  );
  const lead = summary?.oneLiner || ast.frontMatter.abstract || "Paper overview";
  addCard(s2, { x: 0.65, y: 1.55, w: 12.0, h: 1.35, fill: ACCENT_SOFT, border: "C2D7DA" });
  s2.addText(truncate(lead, 420), {
    x: 0.9,
    y: 1.7,
    w: 11.5,
    h: 1.05,
    fontSize: 15,
    bold: true,
    color: TEXT_DARK,
    valign: "middle",
    fontFace: "Helvetica",
  });

  const hasContribs = Boolean(summary?.contributions && summary.contributions.length > 0);
  addCard(s2, { x: 0.65, y: 3.15, w: hasContribs ? 6.2 : 12.0, h: 3.65 });
  s2.addText("PROBLEM STATEMENT", {
    x: 0.85,
    y: 3.3,
    w: 5.8,
    h: 0.3,
    fontSize: 9.5,
    bold: true,
    color: ACCENT,
    charSpacing: 1.5,
  });
  s2.addText(
    truncate(
      summary?.problemStatement?.length
        ? blocksToPlainText(summary.problemStatement)
        : ast.frontMatter.abstract || "See manuscript introduction.",
      hasContribs ? 680 : 1100
    ),
    {
      x: 0.85,
      y: 3.65,
      w: hasContribs ? 5.8 : 11.6,
      h: 2.95,
      fontSize: 12.5,
      color: TEXT_MUTED,
      valign: "top",
    }
  );

  if (hasContribs) {
    addCard(s2, { x: 7.1, y: 3.15, w: 5.55, h: 3.65 });
    s2.addText("KEY CONTRIBUTIONS", {
      x: 7.3,
      y: 3.3,
      w: 5.1,
      h: 0.3,
      fontSize: 9.5,
      bold: true,
      color: ACCENT,
      charSpacing: 1.5,
    });
    s2.addText(
      summary!.contributions!.slice(0, 5).map((c) => ({
        text: truncate(c, 150),
        options: { bullet: true, breakLine: true },
      })),
      {
        x: 7.3,
        y: 3.65,
        w: 5.15,
        h: 2.95,
        fontSize: 12,
        color: TEXT_DARK,
        valign: "top",
      }
    );
  }

  // Slide 3: Methodology & Key Equations
  const s3 = createStyledSlide("Methodology & Key Equations");
  const methodText = summary?.coreMethod?.length
    ? blocksToPlainText(summary.coreMethod)
    : ast.sections
        .filter((s) => /method|approach|model|theory/i.test(s.title))
        .map((s) => `${s.title}: ${s.markdown.slice(0, 350)}`)
        .join("\n\n") || "See manuscript methodology sections.";
  addCard(s3, { x: 0.65, y: 1.55, w: 7.3, h: 5.25 });
  s3.addText(truncate(methodText, 1050), {
    x: 0.85,
    y: 1.75,
    w: 6.9,
    h: 4.85,
    fontSize: 12.5,
    color: TEXT_DARK,
    valign: "top",
  });

  addCard(s3, { x: 8.2, y: 1.55, w: 4.45, h: 5.25, fill: CARD_ALT });
  s3.addText("KEY EQUATIONS", {
    x: 8.4,
    y: 1.72,
    w: 4.0,
    h: 0.3,
    fontSize: 9.5,
    bold: true,
    color: ACCENT,
    charSpacing: 1.5,
  });
  const eqSummary =
    ast.equations.length > 0
      ? ast.equations
          .slice(0, 5)
          .map((e) => `${e.label} (p.${e.page}):\n${truncate(e.tex, 115)}`)
          .join("\n\n")
      : "No numbered display equations extracted.";
  s3.addText(eqSummary, {
    x: 8.4,
    y: 2.08,
    w: 4.05,
    h: 4.55,
    fontSize: 10.5,
    fontFace: "Courier New",
    color: ACCENT,
    valign: "top",
  });

  // Slide 4: Key Results, Takeaways & Limitations
  if (summary) {
    const s4 = createStyledSlide("Key Results & Takeaways");
    addCard(s4, { x: 0.65, y: 1.55, w: 6.1, h: 5.25 });
    s4.addText("QUANTITATIVE & THEORETICAL RESULTS", {
      x: 0.85,
      y: 1.72,
      w: 5.7,
      h: 0.3,
      fontSize: 9.5,
      bold: true,
      color: ACCENT,
      charSpacing: 1.5,
    });
    s4.addText(truncate(blocksToPlainText(summary.keyResults), 900), {
      x: 0.85,
      y: 2.08,
      w: 5.7,
      h: 4.5,
      fontSize: 12.5,
      color: TEXT_DARK,
      valign: "top",
    });

    const hasLim = Boolean(summary.limitations && summary.limitations.length > 0);
    addCard(s4, { x: 7.0, y: 1.55, w: 5.65, h: hasLim ? 3.1 : 5.25 });
    s4.addText("KEY TAKEAWAYS", {
      x: 7.2,
      y: 1.72,
      w: 5.2,
      h: 0.3,
      fontSize: 9.5,
      bold: true,
      color: ACCENT,
      charSpacing: 1.5,
    });
    const bullets = summary.keyTakeaways.slice(0, hasLim ? 4 : 6).map((t) => ({
      text: truncate(t, 165),
      options: { bullet: true, breakLine: true },
    }));
    if (bullets.length > 0) {
      s4.addText(bullets, {
        x: 7.2,
        y: 2.08,
        w: 5.25,
        h: hasLim ? 2.4 : 4.5,
        fontSize: 12,
        color: TEXT_MUTED,
        valign: "top",
      });
    }

    if (hasLim) {
      addCard(s4, { x: 7.0, y: 4.85, w: 5.65, h: 1.95, fill: WARN_BG, border: WARN_BORDER });
      s4.addText("LIMITATIONS", {
        x: 7.2,
        y: 5.0,
        w: 5.2,
        h: 0.28,
        fontSize: 9.5,
        bold: true,
        color: "85580F",
        charSpacing: 1.5,
      });
      s4.addText(
        summary.limitations!.slice(0, 3).map((l) => ({
          text: truncate(l, 130),
          options: { bullet: true, breakLine: true },
        })),
        {
          x: 7.2,
          y: 5.3,
          w: 5.25,
          h: 1.38,
          fontSize: 11,
          color: TEXT_DARK,
          valign: "top",
        }
      );
    }
  }

  // Dedicated Figure Slides (embed cropped figure images when available!)
  const figsWithImages = figureAnalyses.filter((f) => isValidImageDataUri(f.imageDataUri));
  if (figsWithImages.length > 0) {
    for (const fig of figsWithImages.slice(0, 4)) {
      const slide = createStyledSlide(`${fig.label} — Visual Analysis`, `Page ${fig.page}`);
      addCard(slide, { x: 0.65, y: 1.55, w: 6.5, h: 5.25, fill: CARD_BG });
      slide.addImage({
        data: fig.imageDataUri!,
        x: 0.85,
        y: 1.75,
        w: 6.1,
        h: 4.85,
        sizing: { type: "contain", w: 6.1, h: 4.85 },
      });

      addCard(slide, { x: 7.4, y: 1.55, w: 5.25, h: 5.25 });
      let cursorY = 1.75;
      if (fig.takeaway) {
        slide.addText("KEY TAKEAWAY", {
          x: 7.6,
          y: cursorY,
          w: 4.85,
          h: 0.25,
          fontSize: 9.5,
          bold: true,
          color: ACCENT,
          charSpacing: 1.5,
        });
        cursorY += 0.28;
        slide.addText(truncate(fig.takeaway, 260), {
          x: 7.6,
          y: cursorY,
          w: 4.85,
          h: 1.2,
          fontSize: 12.5,
          bold: true,
          color: TEXT_DARK,
          valign: "top",
        });
        cursorY += 1.3;
      }
      if (fig.variables && fig.variables.length > 0) {
        slide.addText("VARIABLES / AXES", {
          x: 7.6,
          y: cursorY,
          w: 4.85,
          h: 0.25,
          fontSize: 9.5,
          bold: true,
          color: ACCENT,
          charSpacing: 1.5,
        });
        cursorY += 0.26;
        slide.addText(truncate(fig.variables.join("  ·  "), 200), {
          x: 7.6,
          y: cursorY,
          w: 4.85,
          h: 0.7,
          fontSize: 10.5,
          color: TEXT_MUTED,
          valign: "top",
        });
        cursorY += 0.8;
      }
      const desc = fig.visionSummary || (fig.blocks?.length ? blocksToPlainText(fig.blocks) : fig.caption);
      slide.addText(truncate(desc, 480), {
        x: 7.6,
        y: cursorY,
        w: 4.85,
        h: Math.max(1.2, 6.6 - cursorY),
        fontSize: 11.5,
        color: TEXT_MUTED,
        valign: "top",
      });
    }
  } else if (figureAnalyses.length > 0 || ast.figures.length > 0) {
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
    const slide = createStyledSlide("Key Figures & Visual Takeaways", `${source.length} figures`);
    addCard(slide, { x: 0.65, y: 1.55, w: 12.0, h: 5.25 });
    const figLines = source.slice(0, 6).map((f) => ({
      text: `${f.label} (p.${f.page}): ${truncate(f.summary, 185)}`,
      options: { bullet: true, breakLine: true },
    }));
    slide.addText(figLines, {
      x: 0.9,
      y: 1.75,
      w: 11.5,
      h: 4.85,
      fontSize: 12.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Pre-Reading Prep Slide
  if (preReading && preReading.prerequisites.length > 0) {
    const slide = createStyledSlide(
      "Pre-Reading Prep & Reading Roadmap",
      `${preReading.difficulty}  •  ~${preReading.estimatedMinutes} min read`
    );
    const hasRoad = preReading.readingRoadmap.length > 0;
    addCard(slide, { x: 0.65, y: 1.55, w: hasRoad ? 6.5 : 12.0, h: 5.25 });
    slide.addText("PREREQUISITES", {
      x: 0.85,
      y: 1.72,
      w: 6.0,
      h: 0.28,
      fontSize: 9.5,
      bold: true,
      color: ACCENT,
      charSpacing: 1.5,
    });
    const items = preReading.prerequisites.slice(0, 5).map((p) => ({
      text: `${p.topic}: ${truncate(p.quickPrimer, 155)}`,
      options: { bullet: true, breakLine: true },
    }));
    slide.addText(items, {
      x: 0.85,
      y: 2.08,
      w: hasRoad ? 6.1 : 11.5,
      h: 4.5,
      fontSize: 12,
      color: TEXT_DARK,
      valign: "top",
    });

    if (hasRoad) {
      addCard(slide, { x: 7.4, y: 1.55, w: 5.25, h: 5.25, fill: CARD_ALT });
      slide.addText("READING ROADMAP", {
        x: 7.6,
        y: 1.72,
        w: 4.85,
        h: 0.28,
        fontSize: 9.5,
        bold: true,
        color: ACCENT,
        charSpacing: 1.5,
      });
      slide.addText(
        preReading.readingRoadmap.slice(0, 6).map((r, i) => ({
          text: `${i + 1}. ${r.sectionLabel}: ${truncate(r.focus, 110)}`,
          options: { bullet: false, breakLine: true },
        })),
        {
          x: 7.6,
          y: 2.08,
          w: 4.85,
          h: 4.5,
          fontSize: 11.5,
          color: TEXT_MUTED,
          valign: "top",
        }
      );
    }
  }

  // Assumptions Audit Slide
  if (
    assumptions &&
    (assumptions.explicitAssumptions.length > 0 || assumptions.implicitAssumptions.length > 0)
  ) {
    const slide = createStyledSlide("Assumptions & Validity Audit");
    addCard(slide, { x: 0.65, y: 1.55, w: 5.85, h: 5.25 });
    slide.addText("EXPLICIT ASSUMPTIONS", {
      x: 0.85,
      y: 1.72,
      w: 5.4,
      h: 0.28,
      fontSize: 9.5,
      bold: true,
      color: ACCENT,
      charSpacing: 1.5,
    });
    slide.addText(
      assumptions.explicitAssumptions.slice(0, 4).map((a) => ({
        text: `${truncate(a.statement, 145)} (If violated: ${truncate(a.impactIfViolated, 95)})`,
        options: { bullet: true, breakLine: true },
      })),
      {
        x: 0.85,
        y: 2.08,
        w: 5.45,
        h: 4.5,
        fontSize: 11.5,
        color: TEXT_DARK,
        valign: "top",
      }
    );

    addCard(slide, { x: 6.75, y: 1.55, w: 5.9, h: 5.25, fill: WARN_BG, border: WARN_BORDER });
    slide.addText("IMPLICIT / HIDDEN ASSUMPTIONS", {
      x: 6.95,
      y: 1.72,
      w: 5.5,
      h: 0.28,
      fontSize: 9.5,
      bold: true,
      color: "85580F",
      charSpacing: 1.5,
    });
    slide.addText(
      assumptions.implicitAssumptions.slice(0, 4).map((a) => ({
        text: `[${a.severity.toUpperCase()}] ${truncate(a.statement, 150)}`,
        options: { bullet: true, breakLine: true },
      })),
      {
        x: 6.95,
        y: 2.08,
        w: 5.5,
        h: 4.5,
        fontSize: 11.5,
        color: TEXT_DARK,
        valign: "top",
      }
    );
  }

  // Selection Explanations & Derivations Slide
  if (selectionThreads.length > 0) {
    const slide = createStyledSlide(
      "Highlighted Explanations & Derivations",
      `${selectionThreads.length} analyzed passage${selectionThreads.length === 1 ? "" : "s"}`
    );
    addCard(slide, { x: 0.65, y: 1.55, w: 12.0, h: 5.25 });
    const items = selectionThreads.slice(0, 5).map((sel) => {
      const answerSnippet = sel.turns[0] ? truncate(blocksToPlainText(sel.turns[0].blocks), 175) : "";
      return {
        text: `${truncate(sel.title, 70)} — ${answerSnippet}`,
        options: { bullet: true, breakLine: true },
      };
    });
    slide.addText(items, {
      x: 0.9,
      y: 1.75,
      w: 11.5,
      h: 4.85,
      fontSize: 12.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Paper Q&A Slide
  if (qaTurns.length > 0) {
    const slide = createStyledSlide("Key Q&A Insights");
    addCard(slide, { x: 0.65, y: 1.55, w: 12.0, h: 5.25 });
    const items = qaTurns.slice(0, 4).map((turn) => ({
      text: `Q: ${truncate(turn.q, 95)} → ${truncate(blocksToPlainText(turn.blocks), 170)}`,
      options: { bullet: true, breakLine: true },
    }));
    slide.addText(items, {
      x: 0.9,
      y: 1.75,
      w: 11.5,
      h: 4.85,
      fontSize: 12.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Practice Derivation Slide
  if (exercise) {
    const slide = createStyledSlide(
      `Derivation Practice: ${truncate(exercise.title, 55)}`,
      `Difficulty: ${exercise.difficulty}`
    );
    addCard(slide, { x: 0.65, y: 1.55, w: 12.0, h: 5.25 });
    const items = [
      { text: `Goal: ${truncate(exercise.goal, 180)}`, options: { bullet: true, breakLine: true } },
      ...(exercise.steps ?? []).slice(0, 5).map((st) => ({
        text: `Step ${st.stepNumber}: ${truncate(st.prompt, 155)}`,
        options: { bullet: true, breakLine: true },
      })),
    ];
    slide.addText(items, {
      x: 0.9,
      y: 1.75,
      w: 11.5,
      h: 4.85,
      fontSize: 12.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // Notes & Highlights Slide
  if (notes.length > 0 || highlights.length > 0) {
    const slide = createStyledSlide("Study Notes & Highlights");
    addCard(slide, { x: 0.65, y: 1.55, w: 12.0, h: 5.25 });
    const items = [
      ...notes.slice(0, 4).map((n) => `${n.title}: ${truncate(n.content, 160)}`),
      ...highlights.slice(0, 3).map((h) => `(p.${h.page}) "${truncate(h.quote, 150)}"`),
    ].map((text) => ({ text, options: { bullet: true, breakLine: true } }));
    slide.addText(items, {
      x: 0.9,
      y: 1.75,
      w: 11.5,
      h: 4.85,
      fontSize: 12.5,
      color: TEXT_DARK,
      valign: "top",
    });
  }

  // References Slide
  if (references.length > 0) {
    const slide = createStyledSlide("Key References Cited", `${references.length} total references`);
    addCard(slide, { x: 0.65, y: 1.55, w: 12.0, h: 5.25 });
    const items = references.slice(0, 7).map((r, i) => ({
      text: `[${i + 1}] ${truncate(r, 175)}`,
      options: { bullet: false, breakLine: true },
    }));
    slide.addText(items, {
      x: 0.9,
      y: 1.75,
      w: 11.5,
      h: 4.85,
      fontSize: 11,
      color: TEXT_MUTED,
      valign: "top",
    });
  }

  // Stamp consistent running footer & slide numbers on all content slides
  for (const { slide, num } of contentSlides) {
    slide.addText(`Know  ·  ${shortTitle}`, {
      x: 0.65,
      y: 7.05,
      w: 9.5,
      h: 0.28,
      fontSize: 9,
      color: TEXT_MUTED,
      fontFace: "Helvetica",
    });
    slide.addText(`${num} / ${slideCount}`, {
      x: 10.65,
      y: 7.05,
      w: 2.0,
      h: 0.28,
      fontSize: 9,
      align: "right",
      color: TEXT_MUTED,
      fontFace: "Courier New",
    });
  }

  const out = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  return Buffer.from(out);
}
