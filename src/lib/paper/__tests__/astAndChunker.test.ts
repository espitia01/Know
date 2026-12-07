import { describe, expect, it } from "vitest";
import { buildPaperAst } from "@/lib/paper/astBuilder";
import { buildPaperChunks } from "@/lib/paper/chunker";
import { generateBibtex } from "@/lib/paper/bibtex";

const SAMPLE_DATALAB_OUTPUT = {
  page_count: 6,
  markdown: `# Attention Is All You Need Revisited

## Abstract

We introduce a simplified attention formulation for dense scientific reasoning.

## 1 Introduction

Transformers rely on scaled dot-product attention (see Eq. (1) and Figure 1).

![Architecture Diagram](fig_arch.png)
Figure 1: Overview of the encoder-decoder attention stack.

## 2 Method

Given queries $Q$, keys $K$, and values $V$, we define:

$$
\\operatorname{Attention}(Q, K, V) = \\operatorname{softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V \\tag{1}
$$

Table 1: Benchmark perplexity across datasets.

| Model | WikiText-103 | Params |
| --- | --- | --- |
| Baseline | 18.4 | 110M |
| Ours | 16.1 | 110M |

## References

[1] Vaswani et al., Attention Is All You Need, NeurIPS 2017.
`,
  json: {
    block_type: "Document",
    children: [
      {
        block_type: "Page",
        page: 0,
        children: [
          {
            id: "blk-fig-1",
            block_type: "Figure",
            page: 0,
            bbox: [72, 180, 520, 410],
            text: "Figure 1: Overview of the encoder-decoder attention stack.",
          },
        ],
      },
    ],
  },
  images: {
    "fig_arch.png": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  },
};

describe("PaperAST builder & section-aware chunker", () => {
  it("extracts sections, numbered equations, figures with bboxes, tables, and references", () => {
    const ast = buildPaperAst(SAMPLE_DATALAB_OUTPUT, { fallbackTitle: "fallback.pdf" });

    expect(ast.version).toBe(2);
    expect(ast.frontMatter.title).toBe("Attention Is All You Need Revisited");
    expect(ast.frontMatter.abstract).toContain("simplified attention formulation");
    expect(ast.pageCount).toBe(6);

    expect(ast.sections.length).toBeGreaterThanOrEqual(4);
    const methodSec = ast.sections.find((s) => s.title === "Method");
    expect(methodSec).toBeDefined();
    expect(methodSec?.number).toBe("2");

    expect(ast.equations).toHaveLength(1);
    expect(ast.equations[0].label).toBe("Eq. (1)");
    expect(ast.equations[0].tex).toContain("\\operatorname{softmax}");
    expect(ast.equations[0].sectionId).toBe(methodSec?.id);

    expect(ast.figures).toHaveLength(1);
    expect(ast.figures[0].label).toBe("Figure 1");
    expect(ast.figures[0].bbox).toEqual([72, 180, 520, 410]);
    expect(ast.figures[0].caption).toContain("encoder-decoder attention stack");

    expect(ast.tables).toHaveLength(1);
    expect(ast.tables[0].label).toBe("Table 1");
    expect(ast.tables[0].markdown).toContain("WikiText-103");

    expect(ast.references.length).toBeGreaterThanOrEqual(1);
  });

  it("builds section-aware chunks with real section titles and cross-references while excluding References", () => {
    const ast = buildPaperAst(SAMPLE_DATALAB_OUTPUT);
    const chunks = buildPaperChunks(ast);

    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.every((c) => c.sectionTitle && c.sectionId)).toBe(true);
    expect(chunks.some((c) => c.sectionTitle === "References")).toBe(false);

    const introChunk = chunks.find((c) => c.sectionTitle === "Introduction");
    expect(introChunk?.equationRefs).toContain("Eq. 1");
    expect(introChunk?.figureRefs).toContain("Figure 1");
  });

  it("generates clean deterministic BibTeX", () => {
    const bib = generateBibtex({
      title: "Scaled Dot-Product Attention",
      authors: [{ name: "Ashish Vaswani" }, { name: "Noam Shazeer" }],
      year: 2025,
      venue: "NeurIPS",
      doi: "10.1234/example.5678",
    });

    expect(bib).toContain("@inproceedings{vaswani2025scaled,");
    expect(bib).toContain("author = {Ashish Vaswani and Noam Shazeer}");
    expect(bib).toContain("doi = {10.1234/example.5678}");
  });
});
