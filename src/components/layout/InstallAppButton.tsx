import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isNativeApp } from "@/lib/platform";

// Chrome/Edge/Android fire `beforeinstallprompt` when the app can be installed;
// we hold on to it and show our own button. iPhone Safari has no such event,
// so there the button opens short "Add to Home Screen" steps instead.
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach(l => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach(l => l());
  });
}

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

const InstallAppButton = ({ className = "" }: { className?: string }) => {
  const [, force] = useState(0);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    const l = () => force(n => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  if (isNativeApp || isStandalone()) return null;
  if (!deferred && !isIOS()) return null;

  const install = async () => {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      force(n => n + 1);
    } else {
      setIosHelp(true);
    }
  };

  return (
    <>
      <button onClick={install} className={className}>
        <Download className="w-4 h-4 shrink-0" />
        Install app
      </button>
      <Dialog open={iosHelp} onOpenChange={setIosHelp}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Install on iPhone</DialogTitle></DialogHeader>
          <ol className="list-decimal pl-5 space-y-2 text-sm">
            <li>Safari mein neeche <strong>Share</strong> button dabayein (box jis se teer upar nikal raha ho).</li>
            <li><strong>Add to Home Screen</strong> chunein.</li>
            <li><strong>Add</strong> dabayein. SmartERP ka icon home screen par aa jayega.</li>
          </ol>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default InstallAppButton;
