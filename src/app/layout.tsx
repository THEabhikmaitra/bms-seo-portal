import type { Metadata, Viewport } from "next";
import { PortalFooter } from "@/components/PortalFooter";
import { PwaInstaller } from "@/components/PwaInstaller";
import "./globals.css";

export const metadata: Metadata = {
  title: "BMS — Off-Page SEO & Backlink Portal",
  description:
    "Self-hosted Off-Page SEO & Backlink Management Portal published by Abhik Maitra (https://theabhikmaitra.com)",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BMS SEO Portal",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900 antialiased">
        <PwaInstaller />
        <div className="flex-1">{children}</div>
        <PortalFooter />
      </body>
    </html>
  );
}
