---
name: Know — Warm Editorial Paper
description: Serene warm-paper academic reading studio preserving Know v1's restrained editorial palette, Inter + Source Serif 4 typography, and paper-edge depth, polished to Impeccable craft standards.
colors:
  warm-paper: "oklch(0.993 0.0035 82)"
  sheet-white: "oklch(1 0 0)"
  paper-card: "oklch(0.997 0.0028 82)"
  espresso-ink: "oklch(0.215 0.016 52)"
  primary-ink: "oklch(0.245 0.018 52)"
  ivory-on-ink: "oklch(0.99 0.003 88)"
  warm-secondary: "oklch(0.962 0.008 82)"
  warm-muted: "oklch(0.951 0.006 82)"
  warm-muted-ink: "oklch(0.425 0.018 72)"
  warm-accent: "oklch(0.938 0.009 92)"
  hairline-border: "oklch(0.865 0.0075 78 / 88%)"
  border-strong: "oklch(0.785 0.009 74 / 94%)"
  mineral-ring: "oklch(0.48 0.06 195)"
  background-note: "oklch(0.965 0.014 215)"
  background-note-accent: "oklch(0.39 0.075 215)"
  highlight-wash: "oklch(0.955 0.045 84)"
  dark-paper: "oklch(0.16 0.012 78)"
  dark-surface: "oklch(0.19 0.014 78)"
  dark-ink: "oklch(0.94 0.008 90)"
  semantic-success: "oklch(0.5 0.13 155)"
  semantic-warning: "oklch(0.68 0.14 72)"
  semantic-error: "oklch(0.54 0.19 25)"
  theme-light-hex: "#fbfaf7"
  theme-dark-hex: "#1c1b18"
  preset-mint: "rgba(52, 211, 153, 0.10)"
  preset-sky: "rgba(59, 130, 246, 0.09)"
  preset-rose: "rgba(244, 114, 182, 0.08)"
  preset-lavender: "rgba(167, 139, 250, 0.09)"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "4rem"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.045em"
  price:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.04em"
  headline-sm:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  subheading:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  lead:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  body:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.75
    letterSpacing: "0em"
  body-sm:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  ui:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.575
    letterSpacing: "0.0045em"
  ui-sm:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  caption:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  micro:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "10px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.08em"
rounded:
  xs: "4px"
  sm: "5px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  "2xl": "48px"
components:
  button-primary:
    backgroundColor: "{colors.espresso-ink}"
    textColor: "{colors.warm-paper}"
    rounded: "{rounded.md}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.espresso-ink}"
    rounded: "{rounded.md}"
    padding: "10px 20px"
  surface-card:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.espresso-ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
  background-callout:
    backgroundColor: "{colors.background-note}"
    textColor: "{colors.espresso-ink}"
    rounded: "{rounded.lg}"
    padding: "14px"
---

# Design System: Know — Warm Editorial Paper

## Overview

**Creative North Star: "The Calm Editorial Desk"**

Know preserves the restrained, warm editorial paper identity established in v1 — closer to a scholarly print monograph and calm reading room than a noisy SaaS dashboard — refined through Impeccable's craft discipline. Warm off-white paper in light mode and warm near-black (never cold blue-black) in dark mode let long-form academic typography and KaTeX mathematics lead every viewport.

Chroma is deliberately restrained: primary actions use crisp foreground/background ink contrast, while subtle warm highlight washes and mineral-tinted `Background` prerequisite callouts make epistemic boundaries immediately legible without visual clutter.

**Key Characteristics:**
- Warm neutral paper light theme and composed warm near-black dark theme tuned together for multi-hour desktop reading.
- Signature Know owl mark (`/logo.png`), v1's editorial landing sequence (calm hero, Arcade product walkthrough + live KaTeX math specimen toggle, university trust strip, `01 / 02 / 03` editorial narrative blocks, serene 3-column pricing), and rotating daily study headlines on the Library screen.
- Paper-edge elevation shadows (`--shadow-xs` through `--shadow-lg`) that register softly at boundaries without heavy floating cards.
- Full Impeccable craft floor: themed `::selection`, `caret-color`, custom scrollbars, `:focus-visible`, `tabular-nums`, `text-wrap: balance/pretty`, `prefers-reduced-motion`, and clean `OwlSpinner` loading states.

## Colors

Restrained warm-paper neutrals carry 95% of every screen so content, math, and epistemic markers remain unmistakable.

### Primary
- **Espresso Ink** (`espresso-ink`) / **Warm Paper** (`warm-paper`): Single high-contrast monochrome pairing for primary buttons (`Create an account`, `Upload PDF`, `Subscribe to Scholar`, `Explain`) and primary typography (>14:1 contrast).

### Secondary
- **Mineral Ring** (`mineral-ring`): Quiet mineral-teal hue reserved for keyboard focus outlines (`:focus-visible`), input carets, and subtle text selection tint.
- **Background Note** (`background-note` / `background-note-accent`): Gentle mineral-tinted callout exclusively marking external `Outside paper` prerequisite derivations so they never blend with paper-grounded claims.
- **Highlight Wash** (`highlight-wash`): Warm paper-highlighter tint for active equations, jump-highlighted paper sections, and Guest Trial banners.

### Neutral
- **Warm Paper** (`warm-paper`), **Sheet White** (`sheet-white`), **Paper Card** (`paper-card`), **Warm Muted** (`warm-muted`), **Hairline Border** (`hairline-border`), and **Dark Paper / Dark Surface / Dark Ink** for late-night study sessions.

### Named Rules
**The Monochrome Ink Rule.** Primary actions rely on crisp ink-on-paper contrast (`bg-foreground text-background`) rather than saturated gradients or decorative brand colors.

**The Epistemic Boundary Rule.** Manuscript claims use calm neutral surfaces and monospace citation chips; outside prerequisite proofs always render in `background-note` with an explicit `Background` badge.

## Typography

**Display & UI Font:** Inter (with system-ui fallback)
**Body Reading Font:** Source Serif 4 (with Georgia fallback)
**Technical/Mono Font:** JetBrains Mono (with ui-monospace fallback)

**Character:** Tight, disciplined sans-serif display and interface hierarchy paired with warm editorial `Source Serif 4` for sustained 68ch paper reading and crisp `JetBrains Mono` strictly for equations, citations, DOIs, BibTeX, and tabular counts.

### Hierarchy
- **Display** (600, 3.75rem, 1.06 line-height, -0.04em tracking): Hero headline only, balanced with `text-wrap: balance`.
- **Headline** (600, 2.25rem, 1.15 line-height, -0.035em tracking): Major landing and page section titles.
- **Body** (400, 1rem, 1.78 line-height, 68ch max measure): Manuscript reading prose in `Source Serif 4`, opening slightly to 1.82 line-height in dark mode.
- **Label** (500, 11px): Monospace citation chips, equation numbers, and tabular metrics (`tabular-nums`).

## Layout

Generous vertical rhythm (`max-w-6xl` on landing and navigation, `max-w-4xl` on Library with a centered `max-w-xl` upload hearth, full-viewport multi-pane Paper Reader). Related controls sit tightly grouped; distinct landing sections separate with subtle `border-border/50` hairlines and generous padding (`py-24`–`py-32`).

## Elevation & Depth

Paper-edge elevation: shadows are subtle enough to register only at edges so nested surfaces inside the Paper Reader never accumulate visual heaviness.

### Shadow Vocabulary
- **Edge Hairline (`--shadow-xs`)**: Active segmented pills and resting paper cards.
- **Panel Lift (`--shadow-md`)**: Landing demo showcase frame.
- **Floating Control (`--shadow-lg`)**: Selection Toolbar, Export dropdown, and Upgrade Account modal.

## Shapes

Restrained soft geometry matching v1: `6px` (`rounded-md`) on buttons and inputs, `8px` (`rounded-lg`) on segmented controls and callouts, `12px` (`rounded-xl`) on primary cards and demo frames, and `9999px` (`rounded-full`) strictly on small status/tier pills.

## Components

### Navigation
- Sticky 56px translucent warm-paper header (`bg-background/95 backdrop-blur-sm border-b border-border/50`) carrying `/logo.png` + `Know`, quiet links (`Product`, `Pricing`, `Community` or `Library`, `Workspaces`, `Settings`), theme switcher, and monochrome `Get started` CTA.

### Loading Screen (`PaperLoadingScreen` & `OwlSpinner`)
- Centered calm loading screen with minimal rotating `OwlSpinner` arc respecting `prefers-reduced-motion`.

### Selection Toolbar & Study Assistant
- Floating frosted paper toolbar (`SelectionToolbar`) anchored over the reader when text is selected; tabbed `AnalysisPane` with segmented `Fast / Balanced / Deep` capability selector and `RichContent` structured KaTeX blocks.

## Do's and Don'ts

### Do:
- **Do** preserve v1's warm editorial paper palette, `/logo.png` mark, Arcade demo showcase, university trust strip, and daily Library study headlines.
- **Do** maintain ≥4.5:1 body text contrast across both light warm-paper and dark warm-near-black themes.
- **Do** keep `Outside paper` Background callouts visually distinct from paper-grounded citations.
- **Do** use `tabular-nums` on every price, page count, quota bar, and section count.

### Don't:
- **Don't** introduce heavy saturated banners, neon-on-dark gradients, eyebrow pill kickers, or generic three-icon feature boxes.
- **Don't** expose raw AI vendor model IDs in the UI — keep only `Fast` / `Balanced` / `Deep`.
- **Don't** add distracting scroll animations or marquees; keep reading surfaces still and calm.
