import type { Metadata } from "next";
import { PortalFooter } from "@/components/PortalFooter";
import "./globals.css";

export const metadata: Metadata = {
  title: "BMS — Off-Page SEO & Backlink Portal",
  description:
    "Self-hosted Off-Page SEO & Backlink Management Portal published by Abhik Maitra (https://theabhikmaitra.com)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900 antialiased">
        <div className="flex-1">{children}</div>
        <PortalFooter />
      </body>
    </html>
  );
}
