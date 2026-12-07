# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

STEM PhD students and academic researchers reading dense mathematics, machine learning, physics, and computer science papers during long, focused desktop study sessions (typically 45 minutes to several hours at a desk or lab monitor, often across both daylight and late-night ambient light).

## Product Purpose

Know turns opaque, multi-column STEM PDFs into an interactive, cleanly typeset academic reading and derivation studio. A researcher uploads a PDF, reads crisp LaTeX-rich Markdown side-by-side with (or toggled against) the original PDF, highlights any equation or claim to unpack skipped derivation steps, inspects figures with vision analysis, asks questions anchored to the full manuscript, and synthesizes findings across multi-paper workspaces.

Success means a researcher stays inside one calm, rigorous study surface from first skim through deep equation derivation, note-taking, practice exercises, and slide/LaTeX export—without losing their place in the paper or wondering whether an AI explanation came from the paper or outside knowledge.

## Positioning

Unlike generic "chat with PDF" wrappers that chunk blind snippets and blur speculation with manuscript text, Know pairs academic OCR (Datalab Marker into a structured PaperAST of sections, equations, figures, tables, and notation) with a three-tier Full-Paper Context Engine:
1. Full-paper prompt caching (≤100k tokens) for holistic manuscript recall.
2. Automatic Anchor Cross-Reference Resolution (`Eq.`, `Fig.`, `Table`, `Sec.`, and extracted Notation Glossary) injected automatically whenever a reader highlights a passage.
3. Grounded-with-Distinction responses where manuscript claims link directly to clickable section/equation anchors while external prerequisite proofs live in explicitly separated Background callouts.

## Operating Context

- **Reading & study workflow**: Landing → instant Guest Trial (1 PDF ≤20 pages, 24h TTL, no sign-up required) or Google/Email sign-in → Library (upload PDF or import from Google Drive, live OCR progress) → Paper Reader (LaTeX Markdown / PDF / Split toggle, collapsible TOC, floating text-selection actions: Explain, Derive, Skipped Steps, Ask, Highlight, Note; resizable right-hand Analysis Pane with Summary, Prep, Assumptions, Q&A, Figures, Practice, Notes; 1-click BibTeX copy and `.pptx`/`.tex`/`.md`/`.html`/`.bib` export) → Multi-Paper Workspaces (cross-paper synthesis Q&A showing agreements and tensions) → Settings & Stripe Billing.
- **Sessions & environment**: Primarily wide desktop viewports (1280px–1920px) for multi-pane reading and math inspection, with responsive adaptation down to laptop/tablet/mobile widths; supports both Light and Dark themes for daytime desk work and late-night study.
- **Tiers & real pricing**: Free (\$0 forever: 3 papers, 60 pages/paper, 30 interactions/mo), Scholar (\$10/mo or \$96/yr: 25 papers, 120 pages/paper, 300 interactions/mo, Deep reasoning, Practice exercises, Exports, Workspaces), Researcher (\$20/mo or \$192/yr: 100 papers, 250 pages/paper, 1,200 interactions/mo, Google Drive import, full synthesis).

## Capabilities and Constraints

- **Stack**: Next.js 15 App Router, React 19, Tailwind CSS v4, KaTeX math rendering, `pdfjs-dist` PDF viewer, Firebase Auth/Firestore/Storage, Stripe Checkout & Customer Portal, OpenRouter AI (`Fast` / `Balanced` / `Deep` capability selector only—never expose raw vendor model IDs in the UI), Datalab Marker OCR.
- **Hard product constraints**:
  - Clean LaTeX Markdown is the default reading mode with 1-click switch to original PDF or Split view.
  - Only capability labels (`Fast`, `Balanced`, `Deep`) appear in the AI mode switcher.
  - Paper-grounded claims and outside `background` prerequisite derivations must remain visually and structurally distinct.
  - All functional routes (`/`, `/library`, `/paper/[id]`, `/workspaces`, `/workspaces/[id]`, `/sign-in`, `/sign-up`, `/settings`) and live API contracts must remain intact.

## Brand Commitments

- Name: **Know**
- Voice: Scholarly, exact, calm, intellectually serious—never hype-driven, gamified, or casual-startup fluff.
- Existing app icons live in `public/` (`icon.png`, `apple-touch-icon.png`, `favicon.ico`, `site.webmanifest`).

## Evidence on Hand

- Real live deployment at `https://know-d5907.web.app` with real Stripe pricing plans, real KaTeX math rendering, real PaperAST section/equation/figure citation structure, and real export formats (`.pptx`, `.tex`, `.md`, `.html`, `.bib`).
- No fabricated user testimonials, university logos, download counts, or benchmark claims may be invented on the landing page. Synthetic paper excerpts used in interactive product demonstrations must be clearly framed as sample paper excerpts (e.g., an illustrative math/ML paper passage).

## Product Principles

1. **Comprehension over chrome**: Every surface serves sustained reading, mathematical clarity, and rapid cross-referencing; UI controls recede when reading and sharpen when interrogating.
2. **Epistemic transparency**: The boundary between what the paper states (linked to exact section/equation anchors) and what is outside prerequisite background is always unmistakable.
3. **Calm precision at long-session scale**: Typography, line measure, math legibility, contrast, and spacing must hold up across two-hour sessions in both light and dark rooms.
4. **Honest proof over marketing claims**: Show the mechanism (equation → resolved anchors → skipped steps & citations) rather than reciting abstract feature slogans.

## Accessibility & Inclusion

- WCAG AA contrast (≥4.5:1 body text, ≥3:1 large text and UI controls) across both light and dark themes.
- Full keyboard navigation, visible focus indicators, semantic landmarks, and `prefers-reduced-motion` support.
