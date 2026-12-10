import type { Metadata, Viewport } from "next";
import { Figtree, Syne } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import "./globals.css";

const display = Syne({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800"],
});

const body = Figtree({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "SIŁA — śledzenie treningów",
  description:
    "Loguj treningi, serie i ciężary. Śledź postępy siłowe w czasie na telefonie i komputerze.",
  applicationName: "SIŁA",
  appleWebApp: {
    capable: true,
    title: "SIŁA",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#e8f0f3",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pl">
      <head>
        {/* use-credentials: the private Cursor gate needs the session cookie on the manifest fetch. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className={`${display.variable} ${body.variable} atmosphere antialiased`}>
        <div className="noise" aria-hidden />
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
