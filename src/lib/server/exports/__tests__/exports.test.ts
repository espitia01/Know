import { describe, expect, it } from "vitest";
import { buildPaperAst } from "@/lib/paper/astBuilder";
import { buildLatexExport } from "@/lib/server/exports/latex";
import { buildMarkdownExport, buildPrintableHtmlExport } from "@/lib/server/exports/markdown";
import { buildPptxExport } from "@/lib/server/exports/pptx";

const TEST_AST = buildPaperAst({
  page_count: 5,
  markdown: `# Score-Based Generative Modeling

## 1 Introduction

Diffusion models reverse a stochastic differential equation.

## 2 Methodology

$$dx = f(x, t)dt + g(t)dw \\tag{1}$$

![SDE schematic](sde.png)
Figure 1: Forward and reverse diffusion paths.
`,
});

const BUNDLE = {
  ast: TEST_AST,
  summary: {
    oneLiner: "Unifies score-based and diffusion models under a single SDE framework.",
    problemStatement: [{ type: "prose" as const, text: "Discrete noise schedules limit sampling flexibility." }],
    coreMethod: [
      { type: "prose" as const, text: "Perturb data via a continuous-time SDE:" },
      { type: "math" as const, display: true, tex: "dx = f(x,t)dt + g(t)dw" },
    ],
    keyResults: [{ type: "prose" as const, text: "Achieves state-of-the-art FID on CIFAR-10." }],
    limitations: ["Slow reverse-time sampling without adaptive solvers."],
    keyTakeaways: ["Continuous SDE generalizes DDPM and SMLD.", "Probability flow ODE enables exact likelihood."],
    citations: [],
  },
  preReading: null,
  assumptions: {
    explicitAssumptions: [
      { statement: "Drift f and diffusion g are Lipschitz continuous.", impactIfViolated: "SDE solution may not be unique." },
    ],
    implicitAssumptions: [
      { statement: "Score network has sufficient capacity across all noise scales.", reasoning: "Approximation error compounds along reverse time.", severity: "high" as const },
    ],
    methodologicalLimits: [],
  },
  notes: [{ title: "Key insight", content: "Check Anderson (1982) reverse-time SDE theorem." }],
  highlights: [{ quote: "Diffusion models reverse a stochastic differential equation.", page: 1 }],
};

describe("Phase 2 Pure-TypeScript Exporters", () => {
  it("generates a compilable LaTeX (.tex) study guide with equations, assumptions, notes, and BibTeX", () => {
    const tex = buildLatexExport(BUNDLE);
    expect(tex).toContain("\\documentclass[11pt]{article}");
    expect(tex).toContain("\\usepackage{amsmath,amssymb}");
    expect(tex).toContain("Score-Based Generative Modeling");
    expect(tex).toContain("dx = f(x,t)dt + g(t)dw");
    expect(tex).toContain("\\section{Assumptions Audit}");
    expect(tex).toContain("\\section{Personal Study Notes}");
    expect(tex).toContain("\\end{document}");
  });

  it("generates clean Study Markdown and printable HTML handouts", () => {
    const md = buildMarkdownExport(BUNDLE);
    expect(md).toContain("# Score-Based Generative Modeling");
    expect(md).toContain("## Structured Summary");
    expect(md).toContain("## Personal Study Notes");
    expect(md).toContain("```bibtex");

    const html = buildPrintableHtmlExport(BUNDLE);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("katex.min.css");
    expect(html).toContain("Score-Based Generative Modeling");
  });

  it("generates a valid binary PowerPoint (.pptx) ZIP archive via pptxgenjs", async () => {
    const buf = await buildPptxExport(BUNDLE);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.byteLength).toBeGreaterThan(10_000);
    // .pptx files are OOXML ZIP archives starting with PK\x03\x04
    expect(buf.subarray(0, 2).toString("utf8")).toBe("PK");
  });
});
