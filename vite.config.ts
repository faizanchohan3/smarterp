import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// Installable app (PWA): home-screen icon, full-screen window, app shell
// cached for fast start. Business data always comes live from Supabase —
// never cached — so rates, stock and ledgers are never stale.
// `vite build --mode mobile` is the Android app build (Capacitor): its files
// ship inside the APK, so it gets no service worker.
const pwa = (mode: string) => VitePWA({
  disable: mode === "mobile",
  registerType: "autoUpdate",
  includeAssets: ["apple-touch-icon.png", "favicon.ico"],
  manifest: {
    id: "/",
    name: "SmartERP — Gold Jewellery",
    short_name: "SmartERP",
    description: "Sales, stock, khata and live Sarafa gold rates for jewellery shops.",
    lang: "en",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#F4F5F1",
    theme_color: "#143A2F",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New sale", url: "/sales", icons: [{ src: "/pwa-192.png", sizes: "192x192" }] },
      { name: "Gold rates", url: "/gold-rates", icons: [{ src: "/pwa-192.png", sizes: "192x192" }] },
    ],
  },
  workbox: {
    globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
    maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
    navigateFallback: "/index.html",
    // Serverless API routes must always hit the network.
    navigateFallbackDenylist: [/^\/api\//],
    cleanupOutdatedCaches: true,
    runtimeCaching: [
      {
        urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
        handler: "CacheFirst",
        options: { cacheName: "google-fonts", expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
      },
    ],
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mode === "development" && componentTagger(), pwa(mode)].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
