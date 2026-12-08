import { describe, expect, it } from "vitest";
import {
  TIERS,
  hasFeature,
  isCapabilityAllowed,
  normalizePlanTier,
} from "@/lib/billing/tiers";
import { assertFeatureAccess, resolveEffectiveCapability } from "@/lib/server/quota";
import { ApiHttpError, extractClientIp, isSameOriginRedirectUrl } from "@/lib/server/http";
import {
  extractPaperReferences,
  normalizeMathDelimiters,
  parseReferenceEntries,
} from "@/lib/latex";
import { selectionLooksLikeMath } from "@/lib/selectionMath";
import { buildPrintableHtmlExport } from "@/lib/server/exports/markdown";
import type { PaperAST } from "@/lib/paper/schema";

describe("1. Security: Redirect validation, IP extraction, and HTML export XSS protection", () => {
  const APP_URL = "https://know-d5907.web.app";

  it("allows same-origin HTTPS redirect URLs", () => {
    expect(isSameOriginRedirectUrl("https://know-d5907.web.app/settings?billing=success", APP_URL, false)).toBe(true);
    expect(isSameOriginRedirectUrl("https://know-d5907.web.app/dashboard", APP_URL, false)).toBe(true);
  });

  it("blocks open redirects, javascript: URLs, credential confusion, and localhost in production", () => {
    expect(isSameOriginRedirectUrl("https://evil.example.com/phish", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("https://know-d5907.web.app.evil.com/settings", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("javascript:alert(1)", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("data:text/html,<script>alert(1)</script>", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("https://user:pass@know-d5907.web.app/settings", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("http://know-d5907.web.app/settings", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("http://localhost:3000/settings", APP_URL, false)).toBe(false);
    expect(isSameOriginRedirectUrl("http://localhost:3000/settings", APP_URL, true)).toBe(true);
  });

  it("extracts valid IPv4/IPv6 client IPs and rejects header injection garbage", () => {
    const req1 = new Request("https://know-d5907.web.app/api", {
      headers: { "x-forwarded-for": "203.0.113.42, 10.0.0.1" },
    });
    expect(extractClientIp(req1)).toBe("203.0.113.42");

    const req2 = new Request("https://know-d5907.web.app/api", {
      headers: { "x-forwarded-for": "2001:db8::1" },
    });
    expect(extractClientIp(req2)).toBe("2001:db8::1");

    const reqMalicious = new Request("https://know-d5907.web.app/api", {
      headers: { "x-forwarded-for": "<script>alert(1)</script>, ../etc/passwd" },
    });
    expect(extractClientIp(reqMalicious)).toBe("unknown");
  });

  it("escapes XSS payloads in printable HTML export while preserving Markdown bold & KaTeX math", () => {
    const ast: PaperAST = {
      version: 2,
      frontMatter: {
        title: 'Test <script>alert("xss")</script> Paper',
        authors: [{ name: '<img src=x onerror=alert(1)>' }],
        venue: undefined,
        year: 2026,
        doi: undefined,
        abstract: 'Velocity **$v_s = 3,500 \\pm 130 \\text{ m s}^{-1}$** in WSe$_2$.',
      },
      sections: [],
      equations: [],
      figures: [],
      tables: [],
      glossary: [],
      references: [],
      bibtex: "@article{test2026, title={Test}}",
      pageCount: 1,
      tokenCount: 100,
      fullMarkdown: "",
    };

    const html = buildPrintableHtmlExport({
      ast,
      summary: null,
      preReading: null,
      assumptions: null,
      notes: [{ title: "Note", content: 'Use `code` and **bold** without <svg onload=alert(1)>' }],
      highlights: [],
    });

    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<svg onload");
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).toContain("<strong>$v_s = 3,500 \\pm 130 \\text{ m s}^{-1}$</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain("renderMathInElement");
  });
});

describe("2. Billing & Rate Limits: Tier matrix, feature gates, and capability locks", () => {
  it("enforces monotonic paper, page, and daily quota limits across tiers", () => {
    expect(TIERS.trial.maxPapers).toBe(1);
    expect(TIERS.trial.maxPagesPerPaper).toBe(20);
    expect(TIERS.trial.dailyTotalCalls).toBe(5);

    expect(TIERS.free.maxPapers).toBe(3);
    expect(TIERS.free.maxPagesPerPaper).toBe(60);
    expect(TIERS.free.dailyTotalCalls).toBe(15);

    expect(TIERS.scholar.maxPapers).toBe(25);
    expect(TIERS.scholar.maxPagesPerPaper).toBe(200);
    expect(TIERS.scholar.dailyTotalCalls).toBe(100);

    expect(TIERS.researcher.maxPapers).toBe(-1);
    expect(TIERS.researcher.maxPagesPerPaper).toBe(400);
    expect(TIERS.researcher.dailyTotalCalls).toBe(300);
  });

  it("keeps feature gates consistent between UI and server assertions", () => {
    expect(hasFeature("trial", "highlights")).toBe(true);
    expect(hasFeature("trial", "bibtex")).toBe(false);
    expect(hasFeature("free", "bibtex")).toBe(true);
    expect(hasFeature("free", "notes")).toBe(true);
    expect(hasFeature("free", "pre_reading")).toBe(false);
    expect(hasFeature("free", "export_pptx")).toBe(false);
    expect(hasFeature("scholar", "pre_reading")).toBe(true);
    expect(hasFeature("scholar", "export_pptx")).toBe(true);
    expect(hasFeature("scholar", "multi_qa")).toBe(false);
    expect(hasFeature("researcher", "multi_qa")).toBe(true);

    expect(() => assertFeatureAccess("trial", "export_pptx")).toThrow(ApiHttpError);
    expect(() => assertFeatureAccess("free", "derivation")).toThrow(ApiHttpError);
    expect(() => assertFeatureAccess("scholar", "multi_qa")).toThrow(ApiHttpError);
    expect(() => assertFeatureAccess("researcher", "multi_qa")).not.toThrow();
  });

  it("enforces reasoning capability locks per tier", () => {
    expect(isCapabilityAllowed("trial", "fast")).toBe(true);
    expect(isCapabilityAllowed("trial", "balanced")).toBe(false);
    expect(isCapabilityAllowed("free", "balanced")).toBe(false);
    expect(isCapabilityAllowed("scholar", "balanced")).toBe(true);
    expect(isCapabilityAllowed("scholar", "deep")).toBe(false);
    expect(isCapabilityAllowed("researcher", "deep")).toBe(true);

    expect(resolveEffectiveCapability("free", "fast")).toBe("fast");
    expect(() => resolveEffectiveCapability("free", "balanced")).toThrow(ApiHttpError);
    expect(() => resolveEffectiveCapability("scholar", "deep")).toThrow(ApiHttpError);
    expect(resolveEffectiveCapability("researcher", "deep")).toBe("deep");

    expect(normalizePlanTier("scholar")).toBe("scholar");
    expect(normalizePlanTier("researcher")).toBe("researcher");
    expect(normalizePlanTier("enterprise")).toBe("free");
    expect(normalizePlanTier(undefined)).toBe("free");
  });
});

describe("3. Text & LaTeX Rendering + References Extraction", () => {
  it("normalizes inline and display LaTeX delimiters while leaving code untouched", () => {
    const raw =
      "We find \\(v_s = 3,500 \\pm 130 \\text{ m s}^{-1}\\) in WSe$_2$ and $ x + y $.\n" +
      "\\[E = mc^2\\]\n" +
      "Keep `\\(not_math\\)` and ```tex\n\\[code_block\\]\n``` intact.";

    const normalized = normalizeMathDelimiters(raw);
    expect(normalized).toContain("$v_s = 3,500 \\pm 130 \\text{ m s}^{-1}$");
    expect(normalized).toContain("WSe$_2$ and $x + y$.");
    expect(normalized).toContain("$$\nE = mc^2\n$$");
    expect(normalized).toContain("`\\(not_math\\)`");
    expect(normalized).toContain("```tex\n\\[code_block\\]\n```");
  });

  it("recovers leaked math JSON literals and converts safe OCR sub/sup tags", () => {
    const raw =
      'Measured { type: "math", display: false, tex: "v_s = 3500 \\\\pm 130" } in MoS<sub>2</sub> (m s<sup>-1</sup>) and <i>Nature</i>.';
    const out = normalizeMathDelimiters(raw);
    expect(out).toContain("$v_s = 3500 \\pm 130$");
    expect(out).toContain("MoS$_{2}$");
    expect(out).toContain("m s$^{-1}$");
    expect(out).toContain("*Nature*");
    expect(out).not.toContain("{ type:");
    expect(out).not.toContain("<sub>");
  });

  it("parses bracketed, numbered, and blank-line separated bibliography entries", () => {
    const numbered = [
      "## References",
      "1. Splendiani, A. et al. Emerging photoluminescence in monolayer MoS2. Nano Lett. 10, 1271–1275 (2010).",
      "2. Mak, K. F., Lee, C., Hone, J., Shan, J. & Heinz, T. F. Atomically thin MoS2. Phys. Rev. Lett. 105, 136805 (2010).",
    ].join("\n");
    const parsed1 = parseReferenceEntries(numbered);
    expect(parsed1).toHaveLength(2);
    expect(parsed1[0]).toContain("Splendiani");
    expect(parsed1[1]).toContain("Phys. Rev. Lett.");

    const blankSeparated = [
      "Novoselov, K. S. et al. Two-dimensional atomic crystals. Proc. Natl Acad. Sci. USA 102, 10451–10453 (2005).",
      "",
      "Geim, A. K. & Grigorieva, I. V. Van der Waals heterostructures. Nature 499, 419–425 (2013).",
    ].join("\n");
    const parsed2 = parseReferenceEntries(blankSeparated);
    expect(parsed2).toHaveLength(2);
    expect(parsed2[0]).toContain("Novoselov");
    expect(parsed2[1]).toContain("Geim");
  });

  it("extracts references from sections fallback on legacy ASTs without ast.references", () => {
    const refs = extractPaperReferences({
      references: [],
      sections: [
        { title: "Introduction", markdown: "Intro text" },
        {
          title: "References",
          markdown:
            "[1] Vaswani, A. et al. Attention Is All You Need. NeurIPS 2017.\n[2] He, K. et al. Deep Residual Learning for Image Recognition. CVPR 2016.",
        },
      ],
    });
    expect(refs).toHaveLength(2);
    expect(refs[0]).toContain("Vaswani");
    expect(refs[1]).toContain("Deep Residual Learning");
  });
});

describe("4. Context-Aware Selection UX (selectionLooksLikeMath)", () => {
  it("detects math, equations, formulas, Greek symbols, and derivatives", () => {
    expect(selectionLooksLikeMath("v_s = 3,500 ± 130 m s⁻¹")).toBe(true);
    expect(selectionLooksLikeMath("\\nabla \\cdot E = \\rho / \\epsilon_0")).toBe(true);
    expect(selectionLooksLikeMath("H = H_e + H_ph + H_{e-ph}")).toBe(true);
    expect(selectionLooksLikeMath("As shown in Equation (3), the bound holds.")).toBe(true);
    expect(selectionLooksLikeMath("g(q) scales linearly with momentum")).toBe(true);
    expect(selectionLooksLikeMath("dy/dx = -ky")).toBe(true);
    expect(selectionLooksLikeMath("ω(q) and α")).toBe(true);
  });

  it("returns false for plain prose passages where Derive/Steps do not apply", () => {
    expect(
      selectionLooksLikeMath(
        "We investigate monolayer semiconductors using ultrafast electron diffraction at room temperature."
      )
    ).toBe(false);
    expect(
      selectionLooksLikeMath(
        "These results highlight the strong coupling between lattice vibrations and electronic excitations in layered materials."
      )
    ).toBe(false);
    expect(selectionLooksLikeMath("Department of Physics, Stanford University, CA, USA")).toBe(
      false
    );
  });
});
