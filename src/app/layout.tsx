import "./globals.css";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";

// This file is required by Next.js but the actual layout is in [locale]/layout.tsx
// Keeping minimal for locale-based routing

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
