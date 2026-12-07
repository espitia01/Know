import { describe, expect, it } from "vitest";
import { buildPaperAst } from "@/lib/paper/astBuilder";
import { resolveAnchorContext } from "@/lib/server/context/anchorResolver";
import {
  buildPaperSystemPrompt,
  FULL_PAPER_CACHE_TOKEN_THRESHOLD,
} from "@/lib/server/context/promptBuilder";

function makeSampleAst() {
  const ast = buildPaperAst({
    page_count: 8,
    markdown: `# Variational Bounds

## 1 Introduction

We study variational inference over latent variables.

## 2 Variational Objective

The evidence lower bound (ELBO) is written as:

$$
\\mathcal{L}(\\theta, \\phi; x) = \\mathbb{E}_{q_\\phi(z|x)}[\\log p_\\theta(x, z) - \\log q_\\phi(z|x)] \\tag{4}
$$

![ELBO curve](elbo.png)
Figure 2: Training ELBO convergence over epochs.

Table 1: Negative log-likelihood comparison.

| Method | NLL |
| --- | --- |
| VAE | 89.2 |
| Ours | 84.7 |

## 3 Discussion

Substituting Eq. (4) into the variance bound explains the slope seen in Figure 2 and Table 1.
`,
  });
  ast.glossary = [
    { symbol: "q_\\phi(z|x)", meaning: "Amortized variational posterior" },
    { symbol: "ELBO", meaning: "Evidence Lower Bound" },
  ];
  ast.figures[0].visionSummary = "Shows monotonic convergence reaching -84.7 after 50 epochs.";
  return ast;
}

describe("Context Management Engine", () => {
  it("automatically resolves referenced equations, figures, tables, sections, and glossary terms", () => {
    const ast = makeSampleAst();
    const resolved = resolveAnchorContext(ast, {
      text: "Substituting Eq. (4) into the ELBO bound explains Figure 2 and Table 1 from Section 2.",
    });

    expect(resolved.equations).toHaveLength(1);
    expect(resolved.equations[0].label).toBe("Eq. (4)");
    expect(resolved.figures).toHaveLength(1);
    expect(resolved.figures[0].label).toBe("Figure 2");
    expect(resolved.tables).toHaveLength(1);
    expect(resolved.tables[0].label).toBe("Table 1");
    expect(resolved.glossaryMatches.some((g) => g.symbol === "ELBO")).toBe(true);

    expect(resolved.renderedContext).toContain("Referenced Equations");
    expect(resolved.renderedContext).toContain("Referenced Figures");
    expect(resolved.renderedContext).toContain("Shows monotonic convergence");
    expect(resolved.renderedContext).toContain("Referenced Tables");
    expect(resolved.renderedContext).toContain("Matching Notation");
  });

  it("uses deterministic full-paper prompt caching for standard papers (<= 100k tokens)", () => {
    const ast = makeSampleAst();
    const first = buildPaperSystemPrompt(ast);
    const second = buildPaperSystemPrompt(ast);

    expect(first.mode).toBe("full_paper_cache");
    expect(first.systemPrefix).toBe(second.systemPrefix);
    expect(first.systemPrefix).toContain("## Table of Contents");
    expect(first.systemPrefix).toContain("## Notation Glossary");
    expect(first.systemPrefix).toContain("## Full Structured Paper");
  });

  it("switches to section-aware RAG mode when a document exceeds 100k tokens", () => {
    const ast = makeSampleAst();
    ast.tokenCount = FULL_PAPER_CACHE_TOKEN_THRESHOLD + 5000;

    const built = buildPaperSystemPrompt(ast, {
      retrievedChunks: [
        {
          sectionId: "sec-2",
          sectionTitle: "Variational Objective",
          pageStart: 2,
          pageEnd: 3,
          text: "[Section: 2 Variational Objective | p.2]\nRetrieved ELBO derivation chunk.",
          equationRefs: ["Eq. 4"],
          figureRefs: ["Figure 2"],
          score: 0.92,
        },
      ],
    });

    expect(built.mode).toBe("section_rag");
    expect(built.systemPrefix).toContain("## Retrieved Relevant Sections");
    expect(built.systemPrefix).toContain("Retrieved ELBO derivation chunk.");
  });
});
