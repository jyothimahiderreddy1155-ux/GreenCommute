import type { Metadata } from "next";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "GreenCommute — Sustainable Mobility & Carbon Intelligence",
  description:
    "Plan multi-modal journeys with real TomTom routing, live traffic, transparent CO2e calculations, travel cost comparisons, and personal carbon analytics.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-[#f4f7f5] text-[#0f1f1a] transition-colors duration-200 dark:bg-[#09110f] dark:text-emerald-50">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
