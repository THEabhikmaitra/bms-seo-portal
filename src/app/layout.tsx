import type { Metadata, Viewport } from "next";
import { PortalFooter } from "@/components/PortalFooter";
import { PwaInstaller } from "@/components/PwaInstaller";
import { getServerSession } from "@/lib/auth";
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let session = null;
  try {
    session = await getServerSession();
  } catch {
    session = null;
  }

  return (
    <html lang="en">
      <body className="flex h-dvh flex-col overflow-hidden bg-slate-50 text-slate-900 antialiased">
        <PwaInstaller />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
        <PortalFooter
          initialAuthenticated={Boolean(session)}
          initialPermissions={session?.permissions ?? null}
        />
      </body>
    </html>
  );
}
