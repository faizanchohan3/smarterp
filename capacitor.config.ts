import type { CapacitorConfig } from "@capacitor/cli";

// Android app shell. The web build (dist/) is bundled inside the app; data
// still comes live from Supabase. appId is permanent once published on the
// Play Store — change it only before the first upload.
const config: CapacitorConfig = {
  appId: "com.smarterp.gold",
  appName: "SmartERP",
  webDir: "dist",
  backgroundColor: "#F4F5F1",
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // Android 15+ is edge-to-edge. index.html sets viewport-fit=cover, so the
    // page draws under the status/nav bars and pads itself with
    // env(safe-area-inset-*) (mobile header, sidebar, login page).
    SystemBars: {
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
      style: "DARK", // light icons, for the velvet-green header
    },
  },
};

export default config;
