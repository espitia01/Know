import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4, JetBrains_Mono } from "next/font/google";
import { ThemeProvider, THEME_INIT_SCRIPT } from "@/components/providers/ThemeProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { BackgroundImageProvider } from "@/components/providers/BackgroundImageProvider";
import "./globals.css";
import "katex/dist/katex.min.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
  style: ["normal", "italic"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://know-d5907.web.app";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Know — Stay with the paper until it makes sense",
    template: "%s — Know",
  },
  description:
    "Transform academic papers into interactive learning experiences. Read clean LaTeX Markdown side-by-side with the original PDF and study with grounded AI derivations, Q&A, and anchored notes.",
  openGraph: {
    title: "Know — Interactive Academic Paper Reader",
    description:
      "Know keeps summaries, derivations, and notes tied to the lines you're reading, so your effort compounds.",
    url: appUrl,
    siteName: "Know",
    type: "website",
    images: [{ url: "/icon.png", width: 512, height: 512, alt: "Know" }],
  },
  twitter: {
    card: "summary",
    title: "Know — Interactive Academic Paper Reader",
    description:
      "Transform academic papers into interactive learning experiences with grounded LaTeX derivations and anchored notes.",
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
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1b18" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`h-full scroll-smooth ${inter.variable} ${sourceSerif.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col antialiased bg-background text-foreground">
        <ThemeProvider>
          <AuthProvider>
            <BackgroundImageProvider />
            {children}
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
