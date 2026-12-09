import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
    title: "PRAMAAN — Every export, proven.",
    description: "AI-Powered Export Compliance & Incentive Intelligence Assistant",
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en">
            <body>{children}</body>
        </html>
    );
}