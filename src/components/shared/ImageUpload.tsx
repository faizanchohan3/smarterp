import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Camera, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface ImageUploadProps {
  currentUrl?: string | null;
  onUpload: (url: string) => void;
  folder?: string;
  size?: "sm" | "md" | "lg";
}

const sizeMap = { sm: "w-16 h-16", md: "w-24 h-24", lg: "w-32 h-32" };

// Phone photos are often 5–10 MB. Shrink to at most 1600px on the long side
// as JPEG before uploading (faster, cheaper, and under the 5 MB bucket limit).
// If the browser can't decode the format (e.g. HEIC on some phones), the
// original file is uploaded unchanged.
const MAX_SIDE = 1600;
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1024 * 1024) { bitmap.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) { bitmap.close(); return file; }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

const ImageUpload = ({ currentUrl, onUpload, folder = "images", size = "md" }: ImageUploadProps) => {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  // Map folder names to actual bucket names
  const getBucket = (folderName: string): string => {
    const map: Record<string, string> = {
      products: "product-images",
      "product-images": "product-images",
      logos: "shop-logos",
      "shop-logos": "shop-logos",
      customers: "customer-photos",
      "customer-photos": "customer-photos",
      suppliers: "supplier-photos",
      "supplier-photos": "supplier-photos",
      "job-cards": "job-card-photos",
      job_cards: "job-card-photos",
      "job-card-photos": "job-card-photos",
      "design-reference": "design-reference",
      custom_orders: "design-reference",
    };
    return map[folderName] || "product-images";
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;

    setUploading(true);
    const file = await shrinkImage(picked);
    const bucket = getBucket(folder);
    const ext = file.name.split(".").pop();
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type || undefined });
    if (error) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
      setUploading(false);
      return;
    }

    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    onUpload(data.publicUrl);
    setUploading(false);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative cursor-pointer group" onClick={() => inputRef.current?.click()}>
        <Avatar className={`${sizeMap[size]} border-2 border-border`}>
          <AvatarImage src={currentUrl || undefined} />
          <AvatarFallback className="bg-muted">
            <Camera className="w-6 h-6 text-muted-foreground" />
          </AvatarFallback>
        </Avatar>
        <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          {uploading ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Camera className="w-5 h-5 text-white" />}
        </div>
      </div>

      {/* Two easy options: take photo with camera (mobile) or pick from gallery/files */}
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={uploading}
          onClick={() => cameraRef.current?.click()}
          className="text-[11px] px-2 py-1 rounded-md border bg-muted/50 hover:bg-muted flex items-center gap-1"
        >
          📷 Camera
        </button>
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="text-[11px] px-2 py-1 rounded-md border bg-muted/50 hover:bg-muted flex items-center gap-1"
        >
          🖼️ Gallery
        </button>
      </div>

      {/* Gallery / file picker */}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} disabled={uploading} />
      {/* Direct camera capture (mobile opens camera app) */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleUpload} disabled={uploading} />
    </div>
  );
};

export default ImageUpload;
