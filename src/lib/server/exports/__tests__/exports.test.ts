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
  selectionThreads: [
    {
      title: "Reverse-Time SDE Derivation",
      selectedText: "dx = f(x, t)dt + g(t)dw",
      action: "derive",
      page: 2,
      turns: [
        {
          q: "derive",
          title: "Reverse-Time SDE Derivation",
          blocks: [
            { type: "prose" as const, text: "Applying Anderson's theorem yields the reverse SDE with score $\\nabla_x \\log p_t(x)$." },
          ],
        },
        {
          q: "Why does the score appear?",
          blocks: [{ type: "prose" as const, text: "It balances forward diffusion probability flux." }],
        },
      ],
    },
  ],
  qaTurns: [
    {
      q: "How does the probability flow ODE relate to the SDE?",
      blocks: [
        { type: "prose" as const, text: "It shares identical marginal densities $p_t(x)$ at every time $t$." },
      ],
    },
  ],
  figureAnalyses: [
    {
      id: "fig-1",
      label: "Figure 1",
      page: 2,
      caption: "Forward and reverse diffusion paths.",
      takeaway: "Reverse trajectories concentrate onto the data manifold.",
      variables: ["time t", "noise scale sigma(t)"],
    },
  ],
  exercise: {
    title: "Derive the Probability Flow ODE",
    goal: "Show that the deterministic ODE matches the Fokker-Planck marginals.",
    difficulty: "standard" as const,
    startingPoint: [{ type: "prose" as const, text: "Start from the Fokker-Planck equation." }],
    steps: [
      {
        stepNumber: 1,
        prompt: "Write the continuity equation for $p_t(x)$.",
        hint: "Use divergence of probability current.",
        solutionBlocks: [{ type: "math" as const, display: true, tex: "\\partial_t p_t = -\\nabla \\cdot (\\tilde{f} p_t)" }],
      },
    ],
    takeaway: "Deterministic sampling preserves exact marginals.",
    citations: [],
  },
  references: [
    "Anderson, B. D. O. Reverse-time diffusion equation models. Stochastic Processes and their Applications (1982).",
  ],
  notes: [{ title: "Key insight", content: "Check Anderson (1982) reverse-time SDE theorem." }],
  highlights: [{ quote: "Diffusion models reverse a stochastic differential equation.", page: 1 }],
};

describe("Phase 2 Pure-TypeScript Exporters", () => {
  it("generates a compilable LaTeX (.tex) study guide consistently containing all Analysis Pane tabs", () => {
    const tex = buildLatexExport(BUNDLE);
    expect(tex).toContain("\\documentclass[11pt]{article}");
    expect(tex).toContain("\\usepackage{amsmath,amssymb}");
    expect(tex).toContain("Score-Based Generative Modeling");
    expect(tex).toContain("dx = f(x,t)dt + g(t)dw");
    expect(tex).toContain("\\section{Assumptions Audit}");
    expect(tex).toContain("\\section{Selection Explanations \\& Derivations}");
    expect(tex).toContain("$\\nabla_x \\log p_t(x)$");
    expect(tex).toContain("\\section{Paper Q\\&A}");
    expect(tex).toContain("\\section{Figure Analyses}");
    expect(tex).toContain("\\section{Derivation Practice: Derive the Probability Flow ODE}");
    expect(tex).toContain("\\section{Personal Study Notes}");
    expect(tex).toContain("\\section{References Cited}");
    expect(tex).toContain("\\end{document}");
  });

  it("generates consistent Study Markdown and printable HTML handouts across all Analysis Pane tabs", () => {
    const md = buildMarkdownExport(BUNDLE);
    expect(md).toContain("# Score-Based Generative Modeling");
    expect(md).toContain("## Structured Summary");
    expect(md).toContain("## Selection Explanations & Derivations");
    expect(md).toContain("## Paper Q&A");
    expect(md).toContain("## Figure Analyses");
    expect(md).toContain("## Derivation Practice: Derive the Probability Flow ODE");
    expect(md).toContain("## Personal Study Notes");
    expect(md).toContain("## References Cited");
    expect(md).toContain("```bibtex");

    const html = buildPrintableHtmlExport(BUNDLE);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("katex.min.css");
    expect(html).toContain("Selection Explanations &amp; Derivations");
    expect(html).toContain("Paper Q&amp;A");
    expect(html).toContain("Figure Analyses");
    expect(html).toContain("References Cited");
  });

  it("generates a valid binary PowerPoint (.pptx) ZIP archive via pptxgenjs", async () => {
    const buf = await buildPptxExport(BUNDLE);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.byteLength).toBeGreaterThan(10_000);
    // .pptx files are OOXML ZIP archives starting with PK\x03\x04
    expect(buf.subarray(0, 2).toString("utf8")).toBe("PK");
  });
});
