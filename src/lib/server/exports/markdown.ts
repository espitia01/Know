import { normalizeMathDelimiters, parseReferenceMetadata } from "@/lib/latex";
import type { ContentBlock } from "@/lib/server/ai/schemas";
import { blocksToPlainText, type ExportBundleInput } from "@/lib/server/exports/types";

function yamlEscape(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;
}

export function buildMarkdownExport(input: ExportBundleInput): string {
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

  const fmLines = [
    "---",
    `title: ${yamlEscape(ast.frontMatter.title)}`,
  ];
  if (ast.frontMatter.authors.length > 0) {
    fmLines.push(
      `authors: [${ast.frontMatter.authors.map((a) => yamlEscape(a.name)).join(", ")}]`
    );
  }
  if (ast.frontMatter.venue) fmLines.push(`venue: ${yamlEscape(ast.frontMatter.venue)}`);
  if (ast.frontMatter.year) fmLines.push(`year: ${ast.frontMatter.year}`);
  if (ast.frontMatter.doi) fmLines.push(`doi: ${yamlEscape(ast.frontMatter.doi)}`);
  fmLines.push(`pages: ${ast.pageCount}`);
  fmLines.push(`generator: "Know Academic Reading Studio"`);
  fmLines.push("---");

  const parts: string[] = [fmLines.join("\n"), `# ${ast.frontMatter.title}`];

  if (ast.frontMatter.authors.length > 0) {
    parts.push(`**Authors:** ${ast.frontMatter.authors.map((a) => a.name).join(", ")}`);
  }
  if (ast.frontMatter.venue || ast.frontMatter.year || ast.frontMatter.doi) {
    parts.push(
      [
        ast.frontMatter.venue,
        ast.frontMatter.year,
        ast.frontMatter.doi && `DOI: ${ast.frontMatter.doi}`,
      ]
        .filter(Boolean)
        .join(" • ")
    );
  }
  if (ast.frontMatter.abstract) {
    parts.push(`## Abstract\n\n${ast.frontMatter.abstract}`);
  }

  // 1. Summary Tab
  if (summary) {
    parts.push(`## Structured Summary\n\n> ${summary.oneLiner}`);
    if (summary.contributions && summary.contributions.length > 0) {
      parts.push(
        `### Core Contributions\n\n${summary.contributions.map((c) => `- ${c}`).join("\n")}`
      );
    }
    if (summary.problemStatement.length > 0) {
      parts.push(`### Problem & Motivation\n\n${blocksToPlainText(summary.problemStatement)}`);
    }
    if (summary.coreMethod.length > 0) {
      parts.push(`### Core Methodology\n\n${blocksToPlainText(summary.coreMethod)}`);
    }
    if (summary.experimentalSetup && summary.experimentalSetup.length > 0) {
      parts.push(`### Experimental Setup\n\n${blocksToPlainText(summary.experimentalSetup)}`);
    }
    if (summary.keyResults.length > 0) {
      parts.push(`### Key Results\n\n${blocksToPlainText(summary.keyResults)}`);
    }
    if (summary.limitations && summary.limitations.length > 0) {
      parts.push(`### Limitations\n\n${summary.limitations.map((l) => `- ${l}`).join("\n")}`);
    }
    if (summary.keyTakeaways.length > 0) {
      parts.push(`### Key Takeaways\n\n${summary.keyTakeaways.map((t) => `- ${t}`).join("\n")}`);
    }
    if (summary.openQuestions && summary.openQuestions.length > 0) {
      parts.push(
        `### Open Questions\n\n${summary.openQuestions.map((q) => `- ${q}`).join("\n")}`
      );
    }
  }

  // 2. Prepare (Pre-Reading) Tab
  if (preReading) {
    parts.push(
      `## Pre-Reading Prep\n\n- **Difficulty:** ${preReading.difficulty}\n- **Estimated Time:** ~${preReading.estimatedMinutes} min`
    );
    if (preReading.overview) {
      parts.push(`### Conceptual Overview\n\n${preReading.overview}`);
    }
    if (preReading.prerequisites.length > 0) {
      parts.push(
        preReading.prerequisites
          .map((p) => `### ${p.topic}\n\n*Why it matters:* ${p.whyItMatters}\n\n${p.quickPrimer}`)
          .join("\n\n")
      );
    }
    if (preReading.keyNotation && preReading.keyNotation.length > 0) {
      const rows = preReading.keyNotation
        .map((n) => `| $${n.symbolTex}$ | ${n.meaning.replace(/\|/g, "\\|")} |`)
        .join("\n");
      parts.push(`### Key Notation\n\n| Symbol | Meaning |\n| --- | --- |\n${rows}`);
    }
    if (preReading.readingRoadmap && preReading.readingRoadmap.length > 0) {
      parts.push(
        `### Recommended Reading Roadmap\n\n${preReading.readingRoadmap
          .map((r, i) => `${i + 1}. **${r.sectionLabel}**: ${r.focus}`)
          .join("\n")}`
      );
    }
  }

  // 3. Assumptions Audit Tab
  if (assumptions) {
    const lines: string[] = [];
    for (const a of assumptions.explicitAssumptions) {
      lines.push(`- **Explicit:** ${a.statement} *(If violated: ${a.impactIfViolated})*`);
    }
    for (const a of assumptions.implicitAssumptions) {
      lines.push(`- **Implicit (${a.severity.toUpperCase()}):** ${a.statement} — ${a.reasoning}`);
    }
    if (assumptions.methodologicalLimits && assumptions.methodologicalLimits.length > 0) {
      for (const m of assumptions.methodologicalLimits) {
        lines.push(`- **Methodological Limit:** ${m}`);
      }
    }
    const blockParts: string[] = [];
    if (lines.length > 0) blockParts.push(lines.join("\n"));
    if (assumptions.reproducibilityNotes) {
      blockParts.push(`### Reproducibility Notes\n\n${assumptions.reproducibilityNotes}`);
    }
    if (blockParts.length > 0) {
      parts.push(`## Assumptions Audit\n\n${blockParts.join("\n\n")}`);
    }
  }

  // 4. Selection Explanations & Derivations Tab
  if (selectionThreads.length > 0) {
    const selSections = selectionThreads.map((sel, idx) => {
      const header = `### ${idx + 1}. ${sel.title} (${sel.action.replace("_", " ")}${sel.page ? `, p.${sel.page}` : ""})`;
      const quote = `> "${sel.selectedText}"`;
      const primary = sel.turns[0] ? blocksToPlainText(sel.turns[0].blocks) : "";
      const followUps = sel.turns
        .slice(1)
        .map((fu) => `**Follow-up:** ${fu.q}\n\n${blocksToPlainText(fu.blocks)}`)
        .join("\n\n");
      return [header, quote, primary, followUps].filter(Boolean).join("\n\n");
    });
    parts.push(`## Selection Explanations & Derivations\n\n${selSections.join("\n\n")}`);
  }

  // 5. Q&A Tab
  if (qaTurns.length > 0) {
    const qaSections = qaTurns.map((turn, idx) => {
      const answer = blocksToPlainText(turn.blocks);
      return `### Q${idx + 1}: ${turn.q}\n\n${answer}`;
    });
    parts.push(`## Paper Q&A\n\n${qaSections.join("\n\n")}`);
  }

  // 6. Figures Tab
  if (figureAnalyses.length > 0) {
    const figSections = figureAnalyses.map((fig) => {
      const chunk: string[] = [`### ${fig.label} (p.${fig.page})`, `> ${fig.caption}`];
      if (fig.takeaway) chunk.push(`**Takeaway:** ${fig.takeaway}`);
      if (fig.variables && fig.variables.length > 0) {
        chunk.push(`**Variables / Axes:** ${fig.variables.join(", ")}`);
      }
      if (fig.blocks && fig.blocks.length > 0) {
        chunk.push(blocksToPlainText(fig.blocks));
      } else if (fig.visionSummary) {
        chunk.push(fig.visionSummary);
      }
      return chunk.join("\n\n");
    });
    parts.push(`## Figure Analyses\n\n${figSections.join("\n\n")}`);
  }

  // 7. Practice (Derivation Exercise) Tab
  if (exercise) {
    const exParts: string[] = [
      `## Derivation Practice: ${exercise.title}`,
      `**Difficulty:** ${exercise.difficulty} | **Goal:** ${exercise.goal}`,
    ];
    if (exercise.startingPoint && exercise.startingPoint.length > 0) {
      exParts.push(`### Starting Point\n\n${blocksToPlainText(exercise.startingPoint)}`);
    }
    for (const step of exercise.steps ?? []) {
      const stepLines = [
        `### Step ${step.stepNumber}`,
        `**Prompt:** ${step.prompt}`,
        step.hint ? `**Hint:** ${step.hint}` : "",
        step.solutionBlocks?.length ? blocksToPlainText(step.solutionBlocks) : "",
      ].filter(Boolean);
      exParts.push(stepLines.join("\n\n"));
    }
    if (exercise.takeaway) {
      exParts.push(`**Takeaway:** ${exercise.takeaway}`);
    }
    parts.push(exParts.join("\n\n"));
  }

  // 8. Personal Study Notes Tab
  if (notes.length > 0) {
    parts.push(
      `## Personal Study Notes\n\n${notes
        .map((n) => `### ${n.title}\n\n${n.content}`)
        .join("\n\n")}`
    );
  }

  // 9. PDF Highlights
  if (highlights.length > 0) {
    parts.push(
      `## Highlights\n\n${highlights.map((h) => `- (p.${h.page}) "${h.quote}"`).join("\n")}`
    );
  }

  // 10. References Cited Tab
  if (references.length > 0) {
    parts.push(
      `## References Cited\n\n${references
        .map((r, i) => `- [${i + 1}] ${r}`)
        .join("\n")}`
    );
  }

  if (ast.bibtex) {
    parts.push(`## BibTeX\n\n\`\`\`bibtex\n${ast.bibtex}\n\`\`\``);
  }

  return normalizeMathDelimiters(parts.join("\n\n")) + "\n";
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Safely renders inline bold, italic, and code spans AFTER HTML escaping so
 * untrusted tags can never be injected. Math delimiters ($...$, $$...$$) are
 * preserved verbatim for KaTeX auto-render.
 */
function formatInlineEscaped(raw: string): string {
  const normalized = normalizeMathDelimiters(raw || "");
  const escaped = escapeHtml(normalized);
  const codeSpans: string[] = [];
  const withPlaceholders = escaped.replace(/`([^`\n]+)`/g, (_m, inner: string) => {
    const idx = codeSpans.push(`<code>${inner}</code>`) - 1;
    return `@@CODE_${idx}@@`;
  });
  const formatted = withPlaceholders
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  return formatted.replace(/@@CODE_(\d+)@@/g, (_m, i: string) => codeSpans[Number(i)] ?? "");
}

function renderParagraphsEscaped(raw: string): string {
  return normalizeMathDelimiters(raw || "")
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => {
      if (para.startsWith("$$") && para.endsWith("$$")) {
        return `<div class="math-block">${escapeHtml(para)}</div>`;
      }
      if (para.startsWith("- ")) {
        const items = para
          .split("\n")
          .map((l) => `<li>${formatInlineEscaped(l.replace(/^- /, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${formatInlineEscaped(para).replace(/\n/g, "<br/>")}</p>`;
    })
    .join("\n");
}

function renderBlocksHtml(blocks?: ContentBlock[]): string {
  if (!blocks || blocks.length === 0) return "";
  return blocks
    .map((b) => {
      switch (b.type) {
        case "heading":
          return `<h4>${formatInlineEscaped(b.text)}</h4>`;
        case "prose":
          return renderParagraphsEscaped(b.text);
        case "math":
          return b.display
            ? `<div class="math-block">$$${escapeHtml(b.tex)}$$</div>`
            : `<span class="math-inline">$${escapeHtml(b.tex)}$</span>`;
        case "list": {
          const tag = b.ordered ? "ol" : "ul";
          const items = b.items.map((item) => `<li>${formatInlineEscaped(item)}</li>`).join("");
          return `<${tag}>${items}</${tag}>`;
        }
        case "quote":
          return `<blockquote>${renderParagraphsEscaped(b.text)}</blockquote>`;
        case "code":
          return `<pre><code>${escapeHtml(b.code)}</code></pre>`;
        case "callout": {
          const cls =
            b.variant === "background"
              ? "callout callout-bg"
              : b.variant === "warning"
                ? "callout callout-warn"
                : "callout callout-paper";
          const badge =
            b.variant === "background"
              ? '<span class="pill pill-mineral">Outside paper · Background</span>'
              : b.variant === "warning"
                ? '<span class="pill pill-warn">Caveat</span>'
                : '<span class="pill">From the paper</span>';
          return `<div class="${cls}"><div class="callout-head"><strong>${formatInlineEscaped(b.title)}</strong>${badge}</div>${renderParagraphsEscaped(b.text)}</div>`;
        }
        case "citation":
          return `<span class="cite-chip">${escapeHtml(b.label)}</span>`;
      }
    })
    .join("\n");
}

function isSafeDataImageUri(uri?: string): boolean {
  if (!uri) return false;
  return /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(uri);
}

/**
 * Generates an editorial, publication-grade printable HTML study monograph
 * (ready for Print -> Save as PDF) with KaTeX math, embedded figures, clickable TOC,
 * epistemic boundary callouts, and structured tables—strictly XSS-safe.
 */
export function buildPrintableHtmlExport(input: ExportBundleInput): string {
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

  const titleHtml = formatInlineEscaped(ast.frontMatter.title);
  const titlePlain = escapeHtml(ast.frontMatter.title);
  const toc: Array<{ id: string; label: string }> = [];
  const bodySections: string[] = [];

  const addSection = (id: string, heading: string, innerHtml: string) => {
    toc.push({ id, label: heading });
    bodySections.push(
      `<section id="${id}" class="study-section"><h2>${escapeHtml(heading)}</h2>${innerHtml}</section>`
    );
  };

  if (ast.frontMatter.abstract) {
    addSection("abstract", "Abstract", `<div class="abstract-box">${renderParagraphsEscaped(ast.frontMatter.abstract)}</div>`);
  }

  if (summary) {
    const parts: string[] = [];
    if (summary.oneLiner) {
      parts.push(`<div class="lead-card">${formatInlineEscaped(summary.oneLiner)}</div>`);
    }
    if (summary.contributions?.length) {
      parts.push(
        `<h3>Core Contributions</h3><ul>${summary.contributions
          .map((c) => `<li>${formatInlineEscaped(c)}</li>`)
          .join("")}</ul>`
      );
    }
    if (summary.problemStatement.length > 0) {
      parts.push(`<h3>Problem &amp; Motivation</h3>${renderBlocksHtml(summary.problemStatement)}`);
    }
    if (summary.coreMethod.length > 0) {
      parts.push(`<h3>Core Methodology</h3>${renderBlocksHtml(summary.coreMethod)}`);
    }
    if (summary.experimentalSetup?.length) {
      parts.push(`<h3>Experimental Setup</h3>${renderBlocksHtml(summary.experimentalSetup)}`);
    }
    if (summary.keyResults.length > 0) {
      parts.push(`<h3>Key Results</h3>${renderBlocksHtml(summary.keyResults)}`);
    }
    if (summary.limitations?.length) {
      parts.push(
        `<div class="callout callout-warn"><div class="callout-head"><strong>Limitations &amp; Scope Boundaries</strong></div><ul>${summary.limitations
          .map((l) => `<li>${formatInlineEscaped(l)}</li>`)
          .join("")}</ul></div>`
      );
    }
    if (summary.keyTakeaways.length > 0) {
      parts.push(
        `<h3>Key Takeaways</h3><ul>${summary.keyTakeaways
          .map((t) => `<li>${formatInlineEscaped(t)}</li>`)
          .join("")}</ul>`
      );
    }
    if (summary.openQuestions?.length) {
      parts.push(
        `<h3>Open Questions</h3><ul>${summary.openQuestions
          .map((q) => `<li>${formatInlineEscaped(q)}</li>`)
          .join("")}</ul>`
      );
    }
    addSection("summary", "Structured Summary", parts.join("\n"));
  }

  if (preReading) {
    const parts: string[] = [
      `<div class="meta-pills"><span class="pill">${escapeHtml(preReading.difficulty)}</span><span class="pill">~${preReading.estimatedMinutes} min close read</span></div>`,
    ];
    if (preReading.overview) {
      parts.push(`<h3>Conceptual Overview</h3>${renderParagraphsEscaped(preReading.overview)}`);
    }
    if (preReading.prerequisites.length > 0) {
      parts.push(
        `<h3>Essential Prerequisites</h3>` +
          preReading.prerequisites
            .map(
              (p) =>
                `<div class="card"><h4>${formatInlineEscaped(p.topic)}</h4><p class="muted"><strong>Why it matters:</strong> ${formatInlineEscaped(p.whyItMatters)}</p><div class="callout callout-bg">${renderParagraphsEscaped(p.quickPrimer)}</div></div>`
            )
            .join("\n")
      );
    }
    if (preReading.keyNotation.length > 0) {
      const rows = preReading.keyNotation
        .map(
          (n) =>
            `<tr><td class="sym-cell">$${escapeHtml(n.symbolTex)}$</td><td>${formatInlineEscaped(n.meaning)}</td></tr>`
        )
        .join("");
      parts.push(
        `<h3>Key Notation Glossary</h3><table class="data-table"><thead><tr><th>Symbol</th><th>Meaning</th></tr></thead><tbody>${rows}</tbody></table>`
      );
    }
    if (preReading.readingRoadmap.length > 0) {
      parts.push(
        `<h3>Reading Roadmap</h3><ol>${preReading.readingRoadmap
          .map(
            (r) =>
              `<li><strong>${escapeHtml(r.sectionLabel)}:</strong> ${formatInlineEscaped(r.focus)}</li>`
          )
          .join("")}</ol>`
      );
    }
    addSection("pre-reading", "Pre-Reading Prep", parts.join("\n"));
  }

  if (assumptions) {
    const parts: string[] = [];
    if (assumptions.explicitAssumptions.length > 0) {
      parts.push(
        `<h3>Explicit Assumptions</h3>` +
          assumptions.explicitAssumptions
            .map(
              (a) =>
                `<div class="card"><p><strong>${formatInlineEscaped(a.statement)}</strong>${a.citation ? ` <span class="cite-chip">${escapeHtml(a.citation.label)}</span>` : ""}</p><p class="muted"><strong>If violated:</strong> ${formatInlineEscaped(a.impactIfViolated)}</p></div>`
            )
            .join("\n")
      );
    }
    if (assumptions.implicitAssumptions.length > 0) {
      parts.push(
        `<h3>Implicit / Hidden Assumptions</h3>` +
          assumptions.implicitAssumptions
            .map(
              (a) =>
                `<div class="card"><div class="callout-head"><strong>${formatInlineEscaped(a.statement)}</strong><span class="pill pill-sev-${escapeHtml(a.severity)}">${escapeHtml(a.severity.toUpperCase())}</span></div><p class="muted">${formatInlineEscaped(a.reasoning)}</p></div>`
            )
            .join("\n")
      );
    }
    if (assumptions.methodologicalLimits?.length) {
      parts.push(
        `<h3>Methodological &amp; Experimental Limits</h3><ul>${assumptions.methodologicalLimits
          .map((m) => `<li>${formatInlineEscaped(m)}</li>`)
          .join("")}</ul>`
      );
    }
    if (assumptions.reproducibilityNotes) {
      parts.push(
        `<div class="callout callout-bg"><div class="callout-head"><strong>Reproducibility Assessment</strong></div>${renderParagraphsEscaped(assumptions.reproducibilityNotes)}</div>`
      );
    }
    if (parts.length > 0) {
      addSection("assumptions", "Assumptions Audit", parts.join("\n"));
    }
  }

  if (selectionThreads.length > 0) {
    const html = selectionThreads
      .map((sel, idx) => {
        const meta = `${sel.action.replace("_", " ")}${sel.page ? ` · p.${sel.page}` : ""}`;
        const primary = sel.turns[0] ? renderBlocksHtml(sel.turns[0].blocks) : "";
        const followUps = sel.turns
          .slice(1)
          .map(
            (fu) =>
              `<div class="followup"><p class="q-label">Follow-up: ${formatInlineEscaped(fu.q)}</p>${renderBlocksHtml(fu.blocks)}</div>`
          )
          .join("\n");
        return `<div class="card"><h3>${idx + 1}. ${formatInlineEscaped(sel.title)} <span class="pill">${escapeHtml(meta)}</span></h3><blockquote>&ldquo;${formatInlineEscaped(sel.selectedText)}&rdquo;</blockquote>${primary}${followUps}</div>`;
      })
      .join("\n");
    addSection("selections", "Selection Explanations & Derivations", html);
  }

  if (qaTurns.length > 0) {
    const html = qaTurns
      .map(
        (turn, idx) =>
          `<div class="card"><p class="q-label">Q${idx + 1}: ${formatInlineEscaped(turn.q)}</p>${renderBlocksHtml(turn.blocks)}</div>`
      )
      .join("\n");
    addSection("qa", "Paper Q&A", html);
  }

  if (figureAnalyses.length > 0) {
    const html = figureAnalyses
      .map((fig) => {
        const imgHtml = isSafeDataImageUri(fig.imageDataUri)
          ? `<div class="figure-frame"><img src="${fig.imageDataUri}" alt="${escapeHtml(fig.label)}" /></div>`
          : "";
        const varsHtml = fig.variables?.length
          ? `<div class="meta-pills">${fig.variables
              .map((v) => `<span class="pill">${formatInlineEscaped(v)}</span>`)
              .join("")}</div>`
          : "";
        const bodyHtml = fig.blocks?.length
          ? renderBlocksHtml(fig.blocks)
          : fig.visionSummary
            ? renderParagraphsEscaped(fig.visionSummary)
            : "";
        return `<div class="card figure-card"><h3>${escapeHtml(fig.label)} <span class="pill">p.${fig.page}</span></h3>${imgHtml}<p class="fig-caption">${formatInlineEscaped(fig.caption)}</p>${fig.takeaway ? `<div class="lead-card"><strong>Takeaway:</strong> ${formatInlineEscaped(fig.takeaway)}</div>` : ""}${varsHtml}${bodyHtml}</div>`;
      })
      .join("\n");
    addSection("figures", "Figure Analyses", html);
  }

  if (exercise) {
    const parts: string[] = [
      `<p><strong>Goal:</strong> ${formatInlineEscaped(exercise.goal)} <span class="pill">${escapeHtml(exercise.difficulty)}</span></p>`,
    ];
    if (exercise.startingPoint?.length) {
      parts.push(`<h3>Starting Point</h3>${renderBlocksHtml(exercise.startingPoint)}`);
    }
    for (const step of exercise.steps ?? []) {
      parts.push(
        `<div class="card"><h4>Step ${step.stepNumber}: ${formatInlineEscaped(step.prompt)}</h4>${step.hint ? `<p class="muted"><strong>Hint:</strong> ${formatInlineEscaped(step.hint)}</p>` : ""}${renderBlocksHtml(step.solutionBlocks)}</div>`
      );
    }
    if (exercise.takeaway) {
      parts.push(
        `<div class="lead-card"><strong>Takeaway:</strong> ${formatInlineEscaped(exercise.takeaway)}</div>`
      );
    }
    addSection("practice", `Derivation Practice: ${exercise.title}`, parts.join("\n"));
  }

  if (notes.length > 0) {
    const html = notes
      .map(
        (n) =>
          `<div class="card"><h3>${formatInlineEscaped(n.title)}</h3>${renderParagraphsEscaped(n.content)}</div>`
      )
      .join("\n");
    addSection("notes", "Personal Study Notes", html);
  }

  if (highlights.length > 0) {
    const html = `<ul>${highlights
      .map(
        (h) =>
          `<li><span class="cite-chip">p.${h.page}</span> &ldquo;${formatInlineEscaped(h.quote)}&rdquo;</li>`
      )
      .join("")}</ul>`;
    addSection("highlights", "Highlights", html);
  }

  if (references.length > 0) {
    const html = `<ol class="ref-list">${references
      .map((r) => {
        const meta = parseReferenceMetadata(r);
        const links: string[] = [];
        if (meta.arxivId) {
          links.push(
            `<a href="https://arxiv.org/abs/${encodeURIComponent(meta.arxivId)}" target="_blank" rel="noopener noreferrer">arXiv:${escapeHtml(meta.arxivId)}</a>`
          );
        }
        if (meta.doi) {
          links.push(
            `<a href="https://doi.org/${encodeURIComponent(meta.doi)}" target="_blank" rel="noopener noreferrer">DOI</a>`
          );
        }
        return `<li>${formatInlineEscaped(r)}${links.length ? ` <span class="ref-links">${links.join(" · ")}</span>` : ""}</li>`;
      })
      .join("")}</ol>`;
    addSection("references", "References Cited", html);
  }

  if (ast.bibtex) {
    addSection("bibtex", "BibTeX Citation", `<pre><code>${escapeHtml(ast.bibtex)}</code></pre>`);
  }

  const authorsHtml =
    ast.frontMatter.authors.length > 0
      ? `<p class="authors">${ast.frontMatter.authors.map((a) => escapeHtml(a.name)).join(", ")}</p>`
      : "";
  const venueParts = [
    ast.frontMatter.venue && escapeHtml(ast.frontMatter.venue),
    ast.frontMatter.year && String(ast.frontMatter.year),
    ast.frontMatter.doi && `DOI: ${escapeHtml(ast.frontMatter.doi)}`,
    `${ast.pageCount} pages`,
  ].filter(Boolean);

  const tocHtml =
    toc.length > 2
      ? `<nav class="toc no-print"><div class="toc-label">Contents</div><div class="toc-links">${toc
          .map((t) => `<a href="#${t.id}">${escapeHtml(t.label)}</a>`)
          .join("")}</div></nav>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${titlePlain} — Know Study Guide</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" crossorigin="anonymous" />
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/contrib/auto-render.min.js" crossorigin="anonymous"
    onload="renderMathInElement(document.body, { delimiters: [{left: '$$', right: '$$', display: true}, {left: '$', right: '$', display: false}, {left: '\\\\(', right: '\\\\)', display: false}, {left: '\\\\[', right: '\\\\]', display: true}], throwOnError: false });"></script>
  <style>
    :root { --paper: #fbfaf7; --surface: #ffffff; --ink: #1e1c1a; --muted: #5c5852; --border: #e5e1d8; --mineral: #2f5d62; --mineral-bg: #f1f6f7; --warn-bg: #fdf8eb; --warn-border: #e6d19a; }
    * { box-sizing: border-box; }
    body { font-family: "Source Serif 4", Georgia, "Times New Roman", serif; background: var(--paper); color: var(--ink); max-width: 840px; margin: 0 auto; padding: 2.5rem 1.75rem 4rem; line-height: 1.72; font-size: 16px; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; padding-bottom: 0.75rem; border-bottom: 1px solid var(--border); font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 12px; color: var(--muted); }
    .print-btn { background: var(--ink); color: var(--paper); border: 0; border-radius: 6px; padding: 0.45rem 0.9rem; font-size: 12px; font-weight: 500; cursor: pointer; }
    .print-btn:hover { opacity: 0.88; }
    header.doc-header { margin-bottom: 2rem; padding-bottom: 1.5rem; border-bottom: 2px solid var(--ink); }
    .kicker { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: var(--mineral); margin-bottom: 0.5rem; }
    h1 { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 2rem; line-height: 1.15; letter-spacing: -0.03em; margin: 0 0 0.75rem; }
    h2 { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 1.25rem; letter-spacing: -0.02em; margin: 2.25rem 0 0.85rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--border); }
    h3 { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 1.02rem; margin: 1.4rem 0 0.5rem; }
    h4 { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 0.94rem; margin: 0.9rem 0 0.35rem; }
    .authors { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 0.92rem; color: var(--muted); margin: 0 0 0.35rem; }
    .venue { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.78rem; color: var(--mineral); margin: 0; }
    .toc { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 1rem 1.25rem; margin-bottom: 2rem; font-family: Inter, system-ui, sans-serif; }
    .toc-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: var(--muted); margin-bottom: 0.5rem; }
    .toc-links { display: flex; flex-wrap: wrap; gap: 0.45rem 1rem; font-size: 13px; }
    .toc-links a { color: var(--ink); text-decoration: none; border-bottom: 1px solid var(--border); }
    .toc-links a:hover { border-color: var(--ink); }
    .lead-card { background: var(--surface); border: 1px solid var(--border); border-left: 3px solid var(--mineral); border-radius: 8px; padding: 0.9rem 1.1rem; margin: 0.75rem 0 1.25rem; font-weight: 500; }
    .abstract-box { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 1rem 1.25rem; font-size: 0.95rem; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 1rem 1.2rem; margin: 0.85rem 0; break-inside: avoid; }
    .callout { border-radius: 8px; padding: 0.85rem 1.05rem; margin: 0.9rem 0; border: 1px solid var(--border); font-size: 0.92rem; break-inside: avoid; }
    .callout-bg { background: var(--mineral-bg); border-color: #c2d7da; }
    .callout-warn { background: var(--warn-bg); border-color: var(--warn-border); }
    .callout-paper { background: #f6f4ef; }
    .callout-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.4rem; font-family: Inter, system-ui, sans-serif; font-size: 0.88rem; }
    .pill, .cite-chip { display: inline-block; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; padding: 0.12rem 0.5rem; border-radius: 999px; border: 1px solid var(--border); background: #f4f2ec; color: var(--muted); vertical-align: middle; }
    .pill-mineral { background: #e2eff1; border-color: #b7d3d7; color: var(--mineral); }
    .pill-warn, .pill-sev-medium { background: var(--warn-bg); border-color: var(--warn-border); color: #85580f; }
    .pill-sev-high { background: #fdecec; border-color: #f3b7b7; color: #9c2b2b; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.6rem 0; }
    .math-block { background: #f6f4ef; border: 1px solid var(--border); border-radius: 8px; padding: 0.75rem 1rem; margin: 0.9rem 0; overflow-x: auto; text-align: center; }
    blockquote { border-left: 3px solid #9c9589; margin: 0.75rem 0; padding: 0.25rem 1rem; color: var(--muted); background: #f8f7f3; font-style: italic; }
    code { font-family: "JetBrains Mono", ui-monospace, monospace; background: #f2efe9; padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.85em; }
    pre { background: #f2efe9; border: 1px solid var(--border); padding: 0.9rem 1rem; border-radius: 8px; overflow-x: auto; font-size: 0.82rem; }
    pre code { background: transparent; padding: 0; }
    .data-table { width: 100%; border-collapse: collapse; margin: 0.75rem 0; font-size: 0.9rem; background: var(--surface); border: 1px solid var(--border); }
    .data-table th, .data-table td { border-bottom: 1px solid var(--border); padding: 0.55rem 0.75rem; text-align: left; }
    .data-table th { font-family: Inter, system-ui, sans-serif; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); background: #f6f4ef; }
    .sym-cell { font-weight: 500; white-space: nowrap; }
    .figure-frame { background: #ffffff; border: 1px solid var(--border); border-radius: 8px; padding: 0.75rem; text-align: center; margin: 0.65rem 0; }
    .figure-frame img { max-width: 100%; max-height: 360px; object-fit: contain; }
    .fig-caption { font-size: 0.88rem; color: var(--muted); font-style: italic; }
    .q-label { font-family: Inter, system-ui, sans-serif; font-weight: 600; color: var(--ink); margin-top: 0; }
    .followup { border-top: 1px dashed var(--border); margin-top: 0.9rem; padding-top: 0.75rem; }
    .muted { color: var(--muted); font-size: 0.92rem; }
    .ref-list { padding-left: 1.4rem; font-size: 0.86rem; line-height: 1.6; }
    .ref-list li { margin-bottom: 0.45rem; }
    .ref-links a { font-family: ui-monospace, monospace; font-size: 11px; color: var(--mineral); text-decoration: none; }
    @page { margin: 0.75in; }
    @media print { body { background: #ffffff; padding: 0; max-width: none; font-size: 11pt; } .no-print { display: none !important; } .card, .callout { box-shadow: none; } }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <span>Know Study Monograph</span>
    <button type="button" class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <header class="doc-header">
    <div class="kicker">Know Academic Study Guide</div>
    <h1>${titleHtml}</h1>
    ${authorsHtml}
    ${venueParts.length ? `<p class="venue">${venueParts.join(" · ")}</p>` : ""}
  </header>
  ${tocHtml}
  ${bodySections.join("\n")}
</body>
</html>`;
}
