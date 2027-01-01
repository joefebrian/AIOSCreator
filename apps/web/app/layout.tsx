import type { Metadata } from "next";
import { Shell } from "@/components/Shell";
import "./globals.css";
import "./inter.css";

export const metadata: Metadata = {
  title: "AIOS Creator",
  description: "Local-first creator OS. Characters, stills, motion, and affiliate UGC on your GPU.",
  icons: {
    icon: "/brand/aios-mark.jpg",
    apple: "/brand/aios-mark.jpg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="min-h-full bg-[#F3F4F8]">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
