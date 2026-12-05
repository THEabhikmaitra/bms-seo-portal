import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["pg", "bcryptjs", "exceljs", "jspdf", "jspdf-autotable"],
};

export default nextConfig;
