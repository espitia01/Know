---
name: Know — Blueprint Folio
description: Architectural blueprint-cobalt frame paired with calm drafting-vellum paper sheets, STIX mathematical typography, and optical amber anchor resolution.
colors:
  blueprint-cobalt: "oklch(0.285 0.105 262)"
  blueprint-deep: "oklch(0.22 0.092 262)"
  blueprint-vellum-ink: "oklch(0.982 0.004 250)"
  blueprint-muted-ink: "oklch(0.825 0.032 252)"
  optical-amber: "oklch(0.69 0.155 68)"
  optical-amber-hover: "oklch(0.735 0.16 70)"
  amber-ink: "oklch(0.165 0.032 55)"
  amber-wash: "oklch(0.935 0.062 80)"
  drafting-vellum: "oklch(0.972 0.006 252)"
  paper-sheet: "oklch(0.996 0.002 250)"
  margin-card: "oklch(0.986 0.005 252)"
  drafting-ink: "oklch(0.185 0.028 260)"
  slate-muted: "oklch(0.425 0.032 258)"
  hairline-rule: "oklch(0.845 0.018 254)"
  night-slate: "oklch(0.155 0.022 260)"
  night-surface: "oklch(0.19 0.025 260)"
  night-ink: "oklch(0.945 0.009 250)"
  semantic-success: "oklch(0.47 0.125 158)"
  semantic-error: "oklch(0.51 0.19 24)"
  theme-cobalt: "#162f66"
  theme-night: "#0c1322"
typography:
  display:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  subheading:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  section:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "STIX Two Text, Georgia, serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.78
    letterSpacing: "0em"
  ui:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  caption:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.06em"
rounded:
  none: "0px"
  sm: "2px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  "2xl": "48px"
components:
  button-primary:
    backgroundColor: "{colors.optical-amber}"
    textColor: "{colors.amber-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.optical-amber-hover}"
    textColor: "{colors.amber-ink}"
  button-structural:
    backgroundColor: "{colors.blueprint-cobalt}"
    textColor: "{colors.blueprint-vellum-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
  button-secondary:
    backgroundColor: "{colors.paper-sheet}"
    textColor: "{colors.drafting-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
  anchor-chip:
    backgroundColor: "{colors.amber-wash}"
    textColor: "{colors.drafting-ink}"
    rounded: "{rounded.none}"
    padding: "2px 8px"
  input-field:
    backgroundColor: "{colors.drafting-vellum}"
    textColor: "{colors.drafting-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
---

# Design System: Know — Blueprint Folio

## Overview

**Creative North Star: "The Optical Drafting Studio"**

Know pairs the architectural authority of a technical blueprint with the quiet focus of a scientific monograph on drafting vellum. Deep blueprint-cobalt owns the structural frame—masthead, hero thesis column, and active control fills—so that the reading surfaces inside it remain bright, crisp, and completely calm for multi-hour mathematical study sessions.

Every surface rejects decorative chrome in favor of disciplined drafting geometry: hairline 1px rules, flat-fill state transitions, optical coordinate ticks along structural margins, and calibrated amber-ochre reserved strictly for primary actions, active equation highlights, and clickable citation anchors. Generic SaaS feature-card grids, pill eyebrow kickers, gradient headlines, and neon-on-dark templates are explicitly refused.

**Key Characteristics:**
- Blueprint-cobalt structural framing around ultra-calm drafting-vellum paper sheets (and night-lab drafting slate in dark mode).
- Official AMS/IEEE scientific serif (`STIX Two Text`) for long-form paper prose harmonized with KaTeX mathematics, paired with `Schibsted Grotesk` for UI and display hierarchy.
- Visible epistemic provenance separating paper-grounded `[Eq. #]` / `[Sec. #]` anchors from clearly badged `Outside paper` background prerequisites.
- Flat-fill state commitment and crisp rectangular architectural geometry (`0px`–`2px` radius) with `tabular-nums` alignment across all metrics and ledgers.

## Colors

The palette commits to three disciplined roles: deep blueprint-cobalt for architecture, cool drafting-vellum neutrals for sustained reading, and optical amber strictly for focal interaction.

### Primary
- **Blueprint Cobalt** (`blueprint-cobalt`): Owns the top navigation masthead, landing thesis spread, active segmented controls, and user query turns.
- **Blueprint Deep** (`blueprint-deep`): Active navigation indicator, hover fill inside cobalt regions, and modal backdrop veil.

### Secondary
- **Optical Amber** (`optical-amber`): Reserved exclusively for primary actions (`Try on your own PDF`, `Upload PDF`, `Subscribe to Scholar`, `Ask`), focus rings, and active equation leader lines.
- **Amber Wash** (`amber-wash`): Soft luminous highlight behind active equations, jump-highlighted paper sections, and clickable citation chips.

### Neutral
- **Drafting Vellum** (`drafting-vellum`): Primary light-mode workspace canvas.
- **Paper Sheet** (`paper-sheet`): High-contrast reading sheet for manuscripts, forms, and pricing ledgers.
- **Margin Card** (`margin-card`): Subtle tonal step for the collapsible outline rail and Study Margin analysis panel.
- **Drafting Ink** (`drafting-ink`): Primary text exceeding 14:1 contrast on light paper sheets.
- **Slate Muted** (`slate-muted`): Secondary metadata and descriptions maintaining ≥6.5:1 contrast.
- **Hairline Rule** (`hairline-rule`): Structural 1px borders dividing ledger rows, tables, and panes.
- **Night Slate / Night Surface / Night Ink**: Composed low-glare dark-room palette for late-night reading sessions (never mechanically inverted).

### Named Rules
**The Rare Amber Rule.** Optical amber carries only primary CTAs, active equation highlights, citation anchors, and keyboard focus rings—never decorative icons or passive backgrounds.

**The Epistemic Boundary Rule.** Paper-grounded citations use amber-wash mono chips; external prerequisite proofs always sit inside a distinct full-bordered callout carrying the `Outside paper` badge.

## Typography

**Display & UI Font:** Schibsted Grotesk (with system-ui fallback)
**Body Reading Font:** STIX Two Text (with Georgia fallback)
**Technical/Mono Font:** JetBrains Mono (with ui-monospace fallback)

**Character:** Swiss neo-grotesk precision for navigation, controls, and display headlines paired with the American Mathematical Society's STIX Two Text serif so running prose blends natively with KaTeX equations.

### Hierarchy
- **Display** (700, 3rem, 1.06 line-height, -0.03em tracking): Landing thesis headline only, balanced with `text-wrap: balance`.
- **Headline** (700, 1.875rem, 1.2 line-height, -0.025em tracking): Section and page titles across Library, Workspaces, Settings, and Reader front matter.
- **Title** (600, 1.125rem, 1.35 line-height): Paper titles, ledger headers, and analysis card headings.
- **Body** (400, 1.03rem, 1.78 line-height, 68ch max measure): Manuscript reading prose in `STIX Two Text`, relaxing to 1.82 line-height in dark mode.
- **Label** (500, 11px, +0.06em tracking, uppercase): Monospace provenance markers, equation tags (`[Eq. 3]`), coordinate ticks, and tabular counts (`tabular-nums`).

### Named Rules
**The Purposeful Mono Rule.** Monospace is used strictly for equations, code, BibTeX, DOI, citation anchors, coordinate ticks, and tabular counts—never as decorative styling on headings or body prose.

## Layout

Desktop-first drafting grid (`max-w-[1440px]` on landing, `max-w-5xl` on Library and Workspaces, full-viewport three-pane studio on the Paper Reader) built on a 4px spacing base (`4px`, `8px`, `16px`, `24px`, `32px`, `48px`). Related groups sit tight (`8px`–`12px`), distinct sections separate cleanly with 1px hairline rules and generous intervals (`32px`–`64px`), and headings always carry more space above than below.

In the Paper Reader, the three columns follow reading priority: optional 240px outline rail with calibrated left ticks (`drafting-ruler-light`), fluid center reading sheet constrained to a comfortable 68–74ch measure (or Split PDF view), and a 380px–440px Study Margin pane on the right.

## Elevation & Depth

Surfaces are flat by default; hierarchy is established through blueprint-cobalt vs. drafting-vellum tonal contrast and crisp 1px hairline borders rather than ambient drop shadows. Elevated shadows appear strictly on floating overlays that sit above active reading text.

### Shadow Vocabulary
- **Floating Overlay** (`box-shadow: 0 10px 28px rgba(12, 22, 48, 0.28)`): Floating Selection Toolbar and Export dropdown menu.
- **Modal Dialog** (`box-shadow: 0 16px 48px rgba(12, 22, 48, 0.32)`): Upgrade Account modal over a deep cobalt veil.

### Named Rules
**The Flat-By-Default Rule.** Static panels, ledger rows, and analysis cards never carry drop shadows; depth comes from surface fills and 1px drafting rules.

## Shapes

Architectural sharpness defines the visual grammar: structural panels, ledger rows, pricing tables, and callout boxes use crisp square corners (`0px`), while interactive controls (buttons, inputs, segmented switches) use a minimal tactile micro-radius (`2px` / `rounded-sm`). Full-pill borders and soft `16px`–`24px` rounded cards are avoided.

## Components

### Buttons
- **Shape:** Minimal architectural corners (`2px` radius).
- **Primary:** Optical amber background with dark amber ink (`10px 18px` padding, 600 weight); lightens cleanly on hover.
- **Structural:** Blueprint cobalt background with vellum ink for secondary high-intent actions and active tab/toggle fills.
- **Secondary:** Paper sheet background with 1px hairline border and drafting ink; shifts to subtle cobalt-tinted accent fill on hover.

### Anchor Chips
- **Style:** Square (`0px`) amber-wash fill with amber hairline border and monospace `[Eq. 3]` / `[Sec. 2.1]` label.
- **State:** Shifts to solid optical amber fill with dark ink on hover/focus and scrolls smoothly to the cited manuscript anchor.

### Ledger Containers & Panels
- **Corner Style:** Square (`0px`).
- **Background:** Paper sheet (`paper-sheet`) on drafting vellum canvas (`drafting-vellum`).
- **Border:** Full 1px hairline border (`hairline-rule`), using hairline dividers (`divide-y` / `divide-x`) instead of nested cards.

### Inputs & Fields
- **Style:** `2px` radius, hairline input border, drafting-vellum background, amber caret (`caret-color`).
- **Focus:** Border shifts crisply to optical amber alongside a 2px keyboard `:focus-visible` ring.

### Navigation
- **Style:** Full-width 56px blueprint-cobalt masthead (`Navbar`) with the `K` architectural monogram mark, vellum links, active `blueprint-deep` fill, theme switcher, and optical amber primary CTA.

### Optical Drafting Ruler
- **Signature Element:** Calibrated CSS hairline tick strip (`.drafting-ruler` on cobalt structural rails and `.drafting-ruler-light` on the Paper Reader outline rail) grounding the studio in technical drafting geometry without obstructing content.

## Do's and Don'ts

### Do:
- **Do** keep the manuscript reading column calm on `paper-sheet` (or `night-surface` in dark mode) at 65–74ch with `STIX Two Text` and KaTeX.
- **Do** use `tabular-nums` on every paper count, page count, section number, quota meter, and price.
- **Do** keep paper-grounded claims and `Outside paper` background prerequisites visually distinct in every AI analysis surface.
- **Do** respect `@media (prefers-reduced-motion: reduce)` across all transitions and animations.

### Don't:
- **Don't** add eyebrow pill badges above headlines, gradient text fills, or three-column icon-card feature grids.
- **Don't** use one-sided colored accent bars on boxes or nested rounded cards inside cards.
- **Don't** expose raw AI vendor model IDs in the UI—keep the capability selector strictly `Fast` / `Balanced` / `Deep`.
- **Don't** spend optical amber on passive decoration; reserve it for primary actions, active equation focus, and citation anchors.
