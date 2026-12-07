import { estimateTokens } from "@/lib/utils";
import type { PaperAST, PaperChunk } from "@/lib/paper/schema";

const TARGET_CHUNK_CHARS = 1800;
const OVERLAP_CHARS = 220;
const MAX_CHUNKS_PER_PAPER = 350;

const EQ_REF_RE = /\b(?:Eq\.?|Equation)\s*\(?(\d+(?:\.\d+)?)\)?/gi;
const FIG_REF_RE = /\b(?:Fig\.?|Figure)\s*(\d+[a-zA-Z]?)\b/gi;

function extractMatches(text: string, regex: RegExp, prefix: string): string[] {
  const found = new Set<string>();
  const re = new RegExp(regex.source, regex.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) found.add(`${prefix}${m[1]}`);
  }
  return Array.from(found);
}

/**
 * Splits markdown into atomic blocks so display math ($$...$$), fenced code,
 * and pipe tables are never broken in half across chunks.
 */
function splitAtomicBlocks(markdown: string): string[] {
  const lines = markdown.split("\n");
  const blocks: string[] = [];
  let buf: string[] = [];
  let inDisplayMath = false;
  let inCodeFence = false;

  const flush = () => {
    const joined = buf.join("\n").trim();
    if (joined) blocks.push(joined);
    buf = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      buf.push(line);
      if (!inCodeFence) flush();
      continue;
    }
    if (!inCodeFence && trimmed === "$$") {
      inDisplayMath = !inDisplayMath;
      buf.push(line);
      if (!inDisplayMath) flush();
      continue;
    }
    if (!inCodeFence && !inDisplayMath && trimmed === "") {
      flush();
      continue;
    }
    buf.push(line);
  }
  flush();
  return blocks;
}

/**
 * Builds section-aware, equation-safe chunks tagged with sectionId, sectionTitle,
 * page range, and equation/figure cross-references for Firestore Vector Search.
 */
export function buildPaperChunks(ast: PaperAST): PaperChunk[] {
  const chunks: PaperChunk[] = [];
  let chunkIndex = 0;

  for (const section of ast.sections) {
    if (/^(references|bibliography)$/i.test(section.title.trim())) {
      continue;
    }
    const blocks = splitAtomicBlocks(section.markdown);
    if (blocks.length === 0) continue;

    let current = "";
    const pushChunk = (body: string) => {
      const trimmed = body.trim();
      if (!trimmed || chunks.length >= MAX_CHUNKS_PER_PAPER) return;
      const prefixed = `[Section: ${section.number ? `${section.number} ` : ""}${section.title} | p.${section.pageStart}]\n${trimmed}`;
      chunks.push({
        chunkIndex,
        sectionId: section.id,
        sectionTitle: section.title,
        pageStart: section.pageStart,
        pageEnd: section.pageEnd,
        text: prefixed,
        equationRefs: extractMatches(trimmed, EQ_REF_RE, "Eq. "),
        figureRefs: extractMatches(trimmed, FIG_REF_RE, "Figure "),
        tokenCount: estimateTokens(prefixed),
      });
      chunkIndex += 1;
    };

    for (const block of blocks) {
      if (!current) {
        current = block;
        continue;
      }
      if (current.length + block.length + 2 <= TARGET_CHUNK_CHARS) {
        current = `${current}\n\n${block}`;
      } else {
        pushChunk(current);
        const tail = current.slice(-OVERLAP_CHARS).trim();
        current = tail && tail.length < block.length ? `${tail}\n\n${block}` : block;
      }
    }
    if (current) {
      pushChunk(current);
    }
  }

  return chunks;
}
