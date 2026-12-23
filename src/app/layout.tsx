import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Newsreader,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://samepage.amplify.app"),
  title: "SamePage — Spoiler-Free Book, Show & Anime Clubs",
  description:
    "Drop reactions, quotes, and theories tied to your exact chapter or episode. AWS Amplify Gen 3 PostgreSQL 17 Row-Level Security physically withholds every future note until you get there.",
  openGraph: {
    type: "website",
    url: "https://samepage.amplify.app",
    siteName: "SamePage",
    title:
      "SamePage — Spoiler-Free Book & Show Clubs Enforced in PostgreSQL 17 RLS",
    description:
      "0 spoiler bytes on the wire. Drop chapter-locked reactions and theories on AWS Amplify Gen 3 Managed PostgreSQL 17.",
  },
  twitter: {
    card: "summary_large_image",
    title:
      "SamePage — Spoiler-Free Book & Show Clubs Enforced in PostgreSQL 17 RLS",
    description:
      "0 spoiler bytes on the wire. Drop chapter-locked reactions and theories on AWS Amplify Gen 3 Managed PostgreSQL 17.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#FAF7F2] text-[#1C1917] font-sans selection:bg-[#FEF3C7] selection:text-[#92400E]">
        {children}
      </body>
    </html>
  );
}
