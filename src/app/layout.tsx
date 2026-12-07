import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });


import AppShell from "@/components/layout/app-shell";
import { FeedbackProvider } from "@/components/ui/feedback-provider";
import { AppTelemetry } from "@/components/telemetry/app-telemetry";

export const metadata: Metadata = {
    title: "ClubFlow — The Operating System for Football Clubs",
    description: "Manage your squad, training attendance, matchday lineups, opposition scouting, and club operations in one place.",
    icons: {
        icon: "/clubflow-logo.png",
    },
    openGraph: {
        title: "ClubFlow — The Operating System for Football Clubs",
        description: "Manage your squad, training attendance, matchday lineups, opposition scouting, and club operations in one place.",
        type: "website",
        siteName: "ClubFlow",
        images: [
            {
                url: "/clubflow-logo.png",
                width: 512,
                height: 512,
                alt: "ClubFlow",
            },
        ],
    },
    twitter: {
        card: "summary",
        title: "ClubFlow — The Operating System for Football Clubs",
        description: "Plan the week. Know your opposition. Win on Saturday.",
        images: ["/clubflow-logo.png"],
    },
};

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
};

import { ClubProvider } from "@/context/club-context";

import { AuthProvider } from "@/context/auth-context";

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en">
            <head>
                <script dangerouslySetInnerHTML={{ __html: `
                    try {
                        if (localStorage.getItem('theme') === 'dark') {
                            document.documentElement.classList.add('dark');
                        } else {
                            document.documentElement.classList.remove('dark');
                        }
                    } catch (e) {}
                ` }} />
            </head>
            <body className={inter.className}>
                <AuthProvider>
                    <ClubProvider>
                        <FeedbackProvider>
                            <AppTelemetry />
                            <AppShell>
                                {children}
                            </AppShell>
                        </FeedbackProvider>
                    </ClubProvider>
                </AuthProvider>
                <script src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"></script>
            </body>
        </html>
    );
}
