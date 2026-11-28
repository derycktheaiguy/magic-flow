import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getActiveTheme } from "@/lib/theme/active";
import { themeCss, themeMode } from "@/lib/theme/themes";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Magic Flow", template: "%s · Magic Flow" },
  description: "CRM and project management for general contractors.",
  applicationName: "Magic Flow",
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
  appleWebApp: { capable: true, title: "Magic Flow", statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

const THEME_CSS = themeCss();

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { theme, brandPrimary, brandPrimaryText } = await getActiveTheme();
  const brandCss = brandPrimary
    ? `:root[data-theme]{--primary:${brandPrimary};--primary-foreground:${brandPrimaryText};--sidebar-primary:${brandPrimary};--sidebar-primary-foreground:${brandPrimaryText};}`
    : "";
  return (
    <html
      lang="en"
      data-theme={theme}
      className={`${geistSans.variable} ${geistMono.variable}${themeMode(theme) === "dark" ? " dark" : ""}`}
    >
      <head>
        {/* quality-gate-ignore: PAT-004 — brandPrimary is validated as #rrggbb in lib/theme/active.ts */}
        <style dangerouslySetInnerHTML={{ __html: THEME_CSS + brandCss }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
