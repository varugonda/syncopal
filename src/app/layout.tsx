import type { Metadata, Viewport } from "next";
import { Fraunces, Figtree } from "next/font/google";
import { auth } from "@/lib/auth";
import { getProfile } from "@/lib/data";
import "./globals.css";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const body = Figtree({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
});

const siteDescription =
  "Compare schedules with multiple friends at once. Upload your roster, find free days together, and stay in sync with your unit.";

function siteUrl() {
  const raw =
    process.env.AUTH_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:3000";
  return new URL(raw);
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: {
    default: "Syncopal",
    template: "%s · Syncopal",
  },
  description: siteDescription,
  applicationName: "Syncopal",
  keywords: [
    "nurse schedule",
    "shift sharing",
    "hospital roster",
    "compare schedules",
    "nursing friends",
  ],
  authors: [{ name: "Syncopal" }],
  creator: "Syncopal",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Syncopal",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192" }],
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Syncopal",
    title: "Syncopal",
    description: siteDescription,
  },
  twitter: {
    card: "summary_large_image",
    title: "Syncopal",
    description: siteDescription,
  },
};

export const viewport: Viewport = {
  themeColor: "#071f1c",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  const profile = session?.user?.id ? await getProfile(session.user.id) : null;

  return (
    <html
      lang="en"
      data-contrast={profile?.high_contrast ? "high" : undefined}
      className={`${display.variable} ${body.variable} h-full`}
    >
      <body className="min-h-full antialiased">{children}</body>
    </html>
  );
}
