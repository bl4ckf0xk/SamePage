import type { Metadata, Viewport } from "next";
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

export const viewport: Viewport = {
  themeColor: "#FAF7F2",
  colorScheme: "light",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://samepage.amplify.app"),
  applicationName: "SamePage",
  title: {
    default: "SamePage — Spoiler-Free Book, Show & Anime Clubs",
    template: "%s · SamePage",
  },
  description:
    "Drop reactions, quotes, and theories tied to your exact chapter or episode. AWS Amplify Gen 3 PostgreSQL 17 Row-Level Security physically withholds every future note until you get there.",
  keywords: [
    "spoiler-free book club",
    "watch club",
    "anime club",
    "reading tracker",
    "PostgreSQL RLS",
    "AWS Amplify Gen 3",
  ],
  appleWebApp: {
    capable: true,
    title: "SamePage",
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    url: "https://samepage.amplify.app",
    siteName: "SamePage",
    title:
      "SamePage — Spoiler-Free Book & Show Clubs Enforced in PostgreSQL 17 RLS",
    description:
      "0 spoiler bytes on the wire. Drop chapter-locked reactions and theories on AWS Amplify Gen 3 Managed PostgreSQL 17.",
    images: [
      {
        url: "/og-cover.png",
        width: 1200,
        height: 630,
        alt: "SamePage Split-Screen Sandbox showing Maya at Chapter 14 and Leo's locked Chapter 14 vault",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title:
      "SamePage — Spoiler-Free Book & Show Clubs Enforced in PostgreSQL 17 RLS",
    description:
      "0 spoiler bytes on the wire. Drop chapter-locked reactions and theories on AWS Amplify Gen 3 Managed PostgreSQL 17.",
    images: ["/og-cover.png"],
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
