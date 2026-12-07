/**
 * Curated subtle dashboard/library background presets (from Know v1).
 * Client-only preference stored per user in localStorage and applied
 * via CSS custom properties (`--bg-user-image`, `--bg-user-opacity`, ...)
 * read by `body::before`.
 */

export type BackgroundPresetId =
  | "none"
  | "mint"
  | "sky"
  | "rose"
  | "lavender"
  | "dots"
  | "grid"
  | "waves";

export type BackgroundPreset = {
  id: BackgroundPresetId;
  label: string;
  image: string;
  imageDark?: string;
  size?: string;
  repeat?: string;
  position?: string;
};

const svg = (body: string, viewBox = "0 0 200 200") =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${viewBox}'>${body}</svg>`
  )}")`;

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: "none",
    label: "Clean",
    image: "none",
  },
  {
    id: "mint",
    label: "Mint",
    image:
      "radial-gradient(ellipse 90% 60% at 10% 0%, rgba(52, 211, 153, 0.10), transparent 55%), " +
      "radial-gradient(ellipse 60% 50% at 100% 100%, rgba(59, 130, 246, 0.05), transparent 60%)",
    imageDark:
      "radial-gradient(ellipse 85% 55% at 8% 5%, rgba(52, 211, 153, 0.11), transparent 58%), " +
      "radial-gradient(ellipse 70% 50% at 100% 100%, rgba(45, 212, 191, 0.06), transparent 62%), " +
      "radial-gradient(ellipse 50% 40% at 50% 50%, rgba(15, 118, 110, 0.14), transparent 70%)",
    size: "cover",
  },
  {
    id: "sky",
    label: "Sky",
    image:
      "radial-gradient(ellipse 85% 55% at 0% 0%, rgba(59, 130, 246, 0.09), transparent 60%), " +
      "radial-gradient(ellipse 60% 50% at 100% 100%, rgba(14, 165, 233, 0.05), transparent 60%)",
    imageDark:
      "radial-gradient(ellipse 90% 60% at 5% 0%, rgba(96, 165, 250, 0.14), transparent 55%), " +
      "radial-gradient(ellipse 65% 50% at 100% 95%, rgba(56, 189, 248, 0.08), transparent 60%), " +
      "radial-gradient(ellipse 45% 35% at 70% 30%, rgba(30, 64, 175, 0.20), transparent 72%)",
    size: "cover",
  },
  {
    id: "rose",
    label: "Rose",
    image:
      "radial-gradient(ellipse 80% 55% at 15% 10%, rgba(244, 114, 182, 0.08), transparent 58%), " +
      "radial-gradient(ellipse 70% 50% at 95% 90%, rgba(251, 146, 60, 0.05), transparent 60%)",
    imageDark:
      "radial-gradient(ellipse 80% 55% at 12% 8%, rgba(251, 113, 133, 0.12), transparent 58%), " +
      "radial-gradient(ellipse 75% 50% at 95% 90%, rgba(244, 63, 94, 0.07), transparent 62%), " +
      "radial-gradient(ellipse 40% 35% at 50% 60%, rgba(136, 19, 55, 0.18), transparent 75%)",
    size: "cover",
  },
  {
    id: "lavender",
    label: "Lavender",
    image:
      "radial-gradient(ellipse 80% 55% at 20% 0%, rgba(167, 139, 250, 0.09), transparent 58%), " +
      "radial-gradient(ellipse 60% 45% at 100% 80%, rgba(99, 102, 241, 0.05), transparent 60%)",
    imageDark:
      "radial-gradient(ellipse 82% 58% at 18% 0%, rgba(167, 139, 250, 0.13), transparent 56%), " +
      "radial-gradient(ellipse 65% 48% at 100% 85%, rgba(129, 140, 248, 0.09), transparent 58%), " +
      "radial-gradient(ellipse 42% 38% at 55% 45%, rgba(67, 56, 202, 0.16), transparent 74%)",
    size: "cover",
  },
  {
    id: "dots",
    label: "Dots",
    image: svg(
      `<defs>
        <pattern id='p' width='28' height='28' patternUnits='userSpaceOnUse'>
          <circle cx='2' cy='2' r='1' fill='rgba(15, 23, 42, 0.10)'/>
        </pattern>
      </defs>
      <rect width='200' height='200' fill='url(#p)'/>`,
      "0 0 200 200"
    ),
    imageDark: svg(
      `<defs>
        <pattern id='pd' width='28' height='28' patternUnits='userSpaceOnUse'>
          <circle cx='2' cy='2' r='1' fill='rgba(241, 245, 249, 0.09)'/>
        </pattern>
      </defs>
      <rect width='200' height='200' fill='url(#pd)'/>`,
      "0 0 200 200"
    ),
    size: "200px 200px",
    repeat: "repeat",
  },
  {
    id: "grid",
    label: "Grid",
    image: svg(
      `<defs>
        <pattern id='g' width='40' height='40' patternUnits='userSpaceOnUse'>
          <path d='M 40 0 L 0 0 0 40' fill='none' stroke='rgba(15, 23, 42, 0.06)' stroke-width='1'/>
        </pattern>
      </defs>
      <rect width='200' height='200' fill='url(#g)'/>`,
      "0 0 200 200"
    ),
    imageDark: svg(
      `<defs>
        <pattern id='gd' width='40' height='40' patternUnits='userSpaceOnUse'>
          <path d='M 40 0 L 0 0 0 40' fill='none' stroke='rgba(241, 245, 249, 0.06)' stroke-width='1'/>
        </pattern>
      </defs>
      <rect width='200' height='200' fill='url(#gd)'/>`,
      "0 0 200 200"
    ),
    size: "200px 200px",
    repeat: "repeat",
  },
  {
    id: "waves",
    label: "Waves",
    image: svg(
      `<path d='M0 150 Q100 100 200 150 T400 150' fill='none' stroke='rgba(15, 23, 42, 0.07)' stroke-width='1'/>
      <path d='M0 220 Q100 170 200 220 T400 220' fill='none' stroke='rgba(15, 23, 42, 0.055)' stroke-width='1'/>
      <path d='M0 290 Q100 240 200 290 T400 290' fill='none' stroke='rgba(15, 23, 42, 0.04)' stroke-width='1'/>`,
      "0 0 400 400"
    ),
    imageDark: svg(
      `<path d='M0 150 Q100 100 200 150 T400 150' fill='none' stroke='rgba(226, 232, 240, 0.075)' stroke-width='1'/>
      <path d='M0 220 Q100 170 200 220 T400 220' fill='none' stroke='rgba(226, 232, 240, 0.055)' stroke-width='1'/>
      <path d='M0 290 Q100 240 200 290 T400 290' fill='none' stroke='rgba(226, 232, 240, 0.04)' stroke-width='1'/>`,
      "0 0 400 400"
    ),
    size: "cover",
    repeat: "no-repeat",
  },
];

export function presetDisplayImage(preset: BackgroundPreset, dark: boolean): string {
  if (preset.id === "none") return "none";
  return dark && preset.imageDark ? preset.imageDark : preset.image;
}

export function backgroundStorageKey(userId: string): string {
  return `know-bg:v2:${userId}`;
}

export type BackgroundState = {
  presetId: BackgroundPresetId;
  opacity: number;
};

export const DEFAULT_BACKGROUND_STATE: BackgroundState = {
  presetId: "none",
  opacity: 0.55,
};

export function readBackgroundCache(userId: string | null): BackgroundState {
  if (typeof window === "undefined" || !userId) return DEFAULT_BACKGROUND_STATE;
  try {
    const raw = window.localStorage.getItem(backgroundStorageKey(userId));
    if (!raw) return DEFAULT_BACKGROUND_STATE;
    const parsed = JSON.parse(raw) as Partial<BackgroundState>;
    const valid = BACKGROUND_PRESETS.some((p) => p.id === parsed.presetId);
    return {
      presetId: valid ? (parsed.presetId as BackgroundPresetId) : "none",
      opacity:
        typeof parsed.opacity === "number" && parsed.opacity >= 0 && parsed.opacity <= 1
          ? parsed.opacity
          : 0.55,
    };
  } catch {
    return DEFAULT_BACKGROUND_STATE;
  }
}

export function writeBackgroundCache(state: BackgroundState, userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(backgroundStorageKey(userId), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyBackgroundState(state: BackgroundState, resolvedDark?: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const dark =
    resolvedDark !== undefined ? resolvedDark : root.classList.contains("dark");
  const preset = BACKGROUND_PRESETS.find((p) => p.id === state.presetId);

  if (preset && preset.id !== "none") {
    const image = dark && preset.imageDark ? preset.imageDark : preset.image;
    root.style.setProperty("--bg-user-image", image);
    root.style.setProperty("--bg-user-size", preset.size ?? "cover");
    root.style.setProperty("--bg-user-repeat", preset.repeat ?? "no-repeat");
    root.style.setProperty("--bg-user-position", preset.position ?? "center");
    root.style.setProperty("--bg-user-opacity", String(state.opacity));
  } else {
    root.style.removeProperty("--bg-user-image");
    root.style.removeProperty("--bg-user-size");
    root.style.removeProperty("--bg-user-repeat");
    root.style.removeProperty("--bg-user-position");
    root.style.setProperty("--bg-user-opacity", "0");
  }
}
