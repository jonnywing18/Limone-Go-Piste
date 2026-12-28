import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import { Suspense } from "react";
import "./globals.css";
import { SessionProvider } from "@/hooks/SessionProvider";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import { DemoControlsLauncher } from "@/components/DemoControlsLauncher";

export const metadata: Metadata = {
  title: "GoPiste Limone",
  description:
    "Find your friends and meet up on the mountain at Limone Piemonte.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GoPiste",
  },
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0f14",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-base text-snow">
        <ServiceWorkerRegistration />
        <SessionProvider>
          {children}
          <Suspense fallback={null}>
            <DemoControlsLauncher />
          </Suspense>
        </SessionProvider>
      </body>
    </html>
  );
}
