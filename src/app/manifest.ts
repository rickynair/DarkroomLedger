import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/brand";
import { DEFAULT_THEME, THEMES } from "@/lib/themes";

// Static manifest: uses the default Darkroom theme colours (the per-user theme only affects the in-page theme-color).
const theme = THEMES.find((t) => t.id === DEFAULT_THEME)!;

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: "Ledger",
    description: "Invoices, quotes, receipts and bookings for photographers.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: theme.bg,
    theme_color: theme.bg,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
