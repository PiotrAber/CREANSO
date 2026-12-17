import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Creanso CMS · Projekty i rozliczenia",
  description: "Panel zespołu Creanso",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
