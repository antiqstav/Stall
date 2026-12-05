import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { DemoBanner } from "@/features/shell/DemoBanner";
import { ToastProvider } from "@/ui/Toast";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Stall — A better bathroom break", template: "%s · Stall" },
  description: "Find a bathroom nearby. Community-shared locations, access codes and honest ratings.",
  applicationName: "Stall",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f2e7",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:z-[3000] focus:top-2 focus:left-2 focus:bg-surface focus:px-4 focus:py-2 focus:rounded-md focus:shadow-lg"
        >
          Skip to content
        </a>
        <ToastProvider>
          <AuthProvider>
            <DemoBanner />
            {children}
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
