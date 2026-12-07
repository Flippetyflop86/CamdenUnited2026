import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

import AppShell from "@/components/layout/app-shell";
import { FeedbackProvider } from "@/components/ui/feedback-provider";
import { AppTelemetry } from "@/components/telemetry/app-telemetry";
import { ClubProvider } from "@/context/club-context";
import { AuthProvider } from "@/context/auth-context";

export const metadata: Metadata = {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://www.clubflow.org.uk"),
    title: "ClubFlow — Spend Less Time Organising. More Time Coaching.",
    description:
        "Your squad, training attendance, matchday starting XI, opposition scouting, and WhatsApp briefings — brought together in one private club hub.",
    icons: {
        icon: "/clubflow-logo.png",
        apple: "/clubflow-logo.png",
    },
    openGraph: {
        title: "ClubFlow — Built for Grassroots & Non-League Football Managers",
        description:
            "Build your Starting XI, track training attendance, paste your WhatsApp squad list, and run matchday in one clean club workspace.",
        url: "https://www.clubflow.org.uk",
        type: "website",
        siteName: "ClubFlow",
        images: [
            {
                url: "/dashboard-screenshot-cropped.png",
                width: 1200,
                height: 630,
                alt: "ClubFlow Football Club Operations Hub",
            },
        ],
    },
    twitter: {
        card: "summary_large_image",
        title: "ClubFlow — Built for Grassroots & Non-League Football Managers",
        description: "Plan the week. Know your opposition. Win on Saturday.",
        images: ["/dashboard-screenshot-cropped.png"],
    },
};

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en">
            <head>
                <script
                    dangerouslySetInnerHTML={{
                        __html: `
                    try {
                        if (localStorage.getItem('theme') === 'dark') {
                            document.documentElement.classList.add('dark');
                        } else {
                            document.documentElement.classList.remove('dark');
                        }
                    } catch (e) {}
                `,
                    }}
                />
            </head>
            <body className={inter.className}>
                <AuthProvider>
                    <ClubProvider>
                        <FeedbackProvider>
                            <AppTelemetry />
                            <AppShell>{children}</AppShell>
                        </FeedbackProvider>
                    </ClubProvider>
                </AuthProvider>
            </body>
        </html>
    );
}
