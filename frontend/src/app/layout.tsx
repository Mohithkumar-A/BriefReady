import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "BriefReady: turn a client's message into a clear brief",
  description:
    "Paste a client's message. See what is confirmed, what is unclear or missing, and what to ask before you quote.",
};

export const viewport: Viewport = {
  themeColor: "#181f23",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${bricolage.variable}`}>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
