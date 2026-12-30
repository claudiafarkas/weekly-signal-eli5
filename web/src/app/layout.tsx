import { Inter } from "next/font/google";
import type { Metadata } from "next";

import { SiteFooter } from "@/components/SiteFooter";
import { SiteSidebar } from "@/components/SiteSidebar";

import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: {
    default: "The Weekly Signal",
    template: "%s · The Weekly Signal",
  },
  description:
    "The Weekly Signal. A Sunday letter on technology, data, and business, explained clearly.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('ws_theme');if(t==='dark')document.documentElement.dataset.theme='dark';}catch(e){}",
          }}
        />
      </head>
      <body>
        <div className="app-shell">
          <SiteSidebar />
          <div className="app-main">
            {children}
            <SiteFooter />
          </div>
        </div>
      </body>
    </html>
  );
}
