import type { Metadata } from "next";
import "./globals.css";
import { themeInitScript } from "@/lib/theme";

export const metadata: Metadata = {
  title: "VSC Training Program",
  icons: { icon: [{ url: "/brand/vsc-mark.svg", type: "image/svg+xml" }], apple: "/brand/vsc-mark.svg" },
  description: "Piattaforma italiana per coaching e programmazione sportiva"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="it" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}