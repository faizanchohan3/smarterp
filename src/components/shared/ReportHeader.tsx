import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface ReportHeaderProps {
  title: string;
  subtitle?: string;
}

/**
 * Shop letterhead for printed reports and invoices: velvet band with the shop's
 * name in the engraving serif, a bullion rule, then the document title.
 * Hidden when the user prints on pre-printed pad (.print-branding).
 */
const ReportHeader = ({ title, subtitle }: ReportHeaderProps) => {
  const { shopName, ownerName, shopPhone, shopAddress, shopLogo } = useAuth();
  const whatsappQrRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (whatsappQrRef.current && shopPhone) {
      const whatsappUrl = `https://wa.me/${shopPhone.replace(/\D/g, "")}`;
      QRCode.toCanvas(whatsappQrRef.current, whatsappUrl, {
        width: 84,
        margin: 1,
        color: { dark: "#143A2F", light: "#ffffff" },
      }).catch(() => {});
    }
  }, [shopPhone]);

  const generated = new Date().toLocaleDateString("en-PK", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

  return (
    <div className="print-branding overflow-hidden rounded-xl border border-[#143A2F]/20 bg-white text-[#18211D] print:rounded-none">
      <div className="flex items-center justify-between gap-6 bg-[#143A2F] px-6 py-5 text-[#F6F1E3] sm:px-8">
        <div className="flex min-w-0 items-center gap-4">
          {shopLogo && (
            <img
              src={shopLogo}
              alt=""
              className="h-16 w-16 shrink-0 rounded-md object-cover ring-1 ring-[#D9BE72]/60"
            />
          )}
          <div className="min-w-0">
            <p className="font-display text-3xl font-bold leading-none sm:text-4xl">{shopName || "Jewellers"}</p>
            {ownerName && <p className="mt-1.5 text-sm opacity-90">{ownerName}</p>}
            {(shopAddress || shopPhone) && (
              <p className="mt-0.5 text-xs opacity-80">
                {[shopAddress, shopPhone].filter(Boolean).join(", ")}
              </p>
            )}
          </div>
        </div>
        {shopPhone && (
          <div className="flex shrink-0 flex-col items-center gap-1">
            <canvas ref={whatsappQrRef} className="rounded bg-white p-0.5" />
            <p className="text-[10px] opacity-85">WhatsApp</p>
          </div>
        )}
      </div>
      <div className="h-[3px] bg-[#B08A2E]" />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 px-6 py-4 sm:px-8">
        <div>
          <h2 className="font-display text-2xl font-bold leading-tight">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-[#4F5D56]">{subtitle}</p>}
        </div>
        <p className="text-xs text-[#4F5D56]">Prepared {generated}</p>
      </div>
    </div>
  );
};

export default ReportHeader;
