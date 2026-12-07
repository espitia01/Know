import type { PaperFrontMatter } from "@/lib/paper/schema";

function slugToken(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 16);
}

function escapeBibValue(value: string): string {
  return value.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

export function generateBibtex(frontMatter: PaperFrontMatter): string {
  const firstAuthor = frontMatter.authors[0]?.name || "unknown";
  const lastName = firstAuthor.trim().split(/\s+/).at(-1) || "unknown";
  const year = frontMatter.year || new Date().getUTCFullYear();
  const titleWord =
    frontMatter.title
      .split(/\s+/)
      .find((w) => w.replace(/[^a-zA-Z]/g, "").length >= 4) || "paper";
  const citeKey = `${slugToken(lastName) || "author"}${year}${slugToken(titleWord) || "paper"}`;

  const fields: Array<[string, string]> = [
    ["title", `{${escapeBibValue(frontMatter.title)}}`],
  ];

  if (frontMatter.authors.length > 0) {
    fields.push([
      "author",
      frontMatter.authors.map((a) => escapeBibValue(a.name)).join(" and "),
    ]);
  }
  if (frontMatter.year) {
    fields.push(["year", String(frontMatter.year)]);
  }
  if (frontMatter.venue) {
    fields.push(["booktitle", escapeBibValue(frontMatter.venue)]);
  }
  if (frontMatter.doi) {
    fields.push(["doi", escapeBibValue(frontMatter.doi)]);
  }

  const entryType = frontMatter.venue?.toLowerCase().includes("journal")
    ? "article"
    : frontMatter.venue
      ? "inproceedings"
      : "misc";

  const body = fields.map(([k, v]) => `  ${k} = {${v}}`).join(",\n");
  return `@${entryType}{${citeKey},\n${body}\n}`;
}
