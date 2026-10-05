import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { APP_NAME, TAGLINE } from "@/lib/brand";
import { currentTheme } from "@/lib/theme";
import { THEMES } from "@/lib/themes";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: `${APP_NAME} — ${TAGLINE}`,
  description: "Invoices and quotations for photographers.",
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Ledger", statusBarStyle: "black" },
};

export async function generateViewport(): Promise<Viewport> {
  const id = await currentTheme();
  const t = THEMES.find((x) => x.id === id)!;
  return { themeColor: t.bg, width: "device-width", initialScale: 1 };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = await currentTheme();
  return (
    <html lang="en" data-theme={theme} className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
