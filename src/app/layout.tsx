import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk, STIX_Two_Text, JetBrains_Mono } from "next/font/google";
import { ThemeProvider, THEME_INIT_SCRIPT } from "@/components/providers/ThemeProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import "./globals.css";
import "katex/dist/katex.min.css";

const schibstedGrotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

const stixTwoText = STIX_Two_Text({
  subsets: ["latin"],
  variable: "--font-stix",
  display: "swap",
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  weight: ["400", "500", "600"],
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://know-d5907.web.app";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Know — Interactive Academic Paper Reader",
    template: "%s — Know",
  },
  description:
    "Upload any STEM PDF, read clean LaTeX Markdown side-by-side with the original paper, and study with grounded equation derivations, anchor cross-references, and figure analysis.",
  openGraph: {
    title: "Know — Interactive Academic Paper Reader",
    description:
      "Read dense STEM papers in clean LaTeX Markdown with automatic equation cross-referencing, skipped-step derivations, and grounded citations.",
    url: appUrl,
    siteName: "Know",
    type: "website",
    images: [{ url: "/icon.png", width: 512, height: 512, alt: "Know — Academic Paper Reader" }],
  },
  twitter: {
    card: "summary",
    title: "Know — Interactive Academic Paper Reader",
    description:
      "Read dense STEM papers in clean LaTeX Markdown with automatic equation cross-referencing and grounded derivations.",
    images: ["/icon.png"],
  },
  icons: {
    icon: [
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
  },
  manifest: "/site.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#162f66" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1322" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`h-full scroll-smooth ${schibstedGrotesk.variable} ${stixTwoText.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col antialiased bg-background text-foreground">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
