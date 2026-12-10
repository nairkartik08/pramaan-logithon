import type { Metadata } from "next";

import { AppShell } from "@/components/layout/app-shell";
import { ShipmentProvider } from "@/hooks/use-shipment-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRAMAAN — Export Readiness Passport",
  description:
    "AI-Powered Export Compliance & Incentive Intelligence Assistant (Team Hackaholics | LogiTHON 2026)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <ShipmentProvider>
          <AppShell>{children}</AppShell>
        </ShipmentProvider>
      </body>
    </html>
  );
}
