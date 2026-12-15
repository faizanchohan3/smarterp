import { Capacitor } from "@capacitor/core";

// Inside the Android app the page runs from https://localhost, so anything
// that must reach the real website — the /api serverless functions and links
// sent by email — has to use the live site's address instead.
export const isNativeApp = Capacitor.isNativePlatform();

const LIVE_SITE = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined) || "https://smarterp-cloud-main.vercel.app";

export const siteOrigin = () => (isNativeApp ? LIVE_SITE : window.location.origin);

export const apiUrl = (path: string) => (isNativeApp ? `${LIVE_SITE}${path}` : path);
