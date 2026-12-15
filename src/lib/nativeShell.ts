import { App } from "@capacitor/app";
import { isNativeApp } from "@/lib/platform";

// Android hardware Back: go to the previous screen like a browser would, and
// only leave the app from the first screen. Without this, Back closes the app.
export function initNativeShell() {
  if (!isNativeApp) return;
  App.addListener("backButton", ({ canGoBack }) => {
    // Close an open dialog/sheet first (Radix closes on Escape).
    const openDialog = document.querySelector('[role="dialog"][data-state="open"]');
    if (openDialog) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return;
    }
    if (canGoBack) window.history.back();
    else App.exitApp();
  });
}
