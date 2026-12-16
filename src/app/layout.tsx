import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader, Noto_Sans_Thai } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { Toaster } from "@/components/ui/sonner";
import { brandCss, DEFAULT_BRAND } from "@/brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Karant.ai sets conversation text and page titles in Newsreader (Regular, Italic, Medium).
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"] });
const notoThai = Noto_Sans_Thai({ variable: "--font-noto-thai", subsets: ["thai"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "WeWebPlus",
  description: "WeWebPlus — AI Software Factory",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} ${notoThai.variable} h-full antialiased`}>
      <head>
        {/* The default brand for the first paint; BrandProvider replaces it with the working organization's. */}
        <style>{brandCss(DEFAULT_BRAND)}</style>
      </head>
      <body className="h-full overflow-hidden bg-background">
        <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up">{children}</ClerkProvider>
        {/* Here, not in the app shell, so a toast survives navigating from /invite into the app. */}
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
