import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { voidSale } from "@/lib/voidSale";

interface VoidSaleDialogProps {
  sale: { id: string; invoice_number: string } | null;
  onOpenChange: (open: boolean) => void;
  onVoided: () => void;
}

/** Asks for a reason, then voids the sale. The invoice stays on record. */
const VoidSaleDialog = ({ sale, onOpenChange, onVoided }: VoidSaleDialogProps) => {
  const { businessId, user } = useAuth();
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const close = (open: boolean) => {
    if (busy) return;
    if (!open) setReason("");
    onOpenChange(open);
  };

  const confirm = async () => {
    if (!sale || !businessId) return;
    setBusy(true);
    const { error } = await voidSale({ sale, reason, businessId, userId: user?.id });
    setBusy(false);
    if (error) {
      toast({ title: "Void nahi hui", description: error, variant: "destructive" });
      return;
    }
    toast({ title: `Invoice ${sale.invoice_number} void ho gayi`, description: "Stock wapas aa gaya, hisaab se nikal gayi. Record mehfooz hai." });
    setReason("");
    onOpenChange(false);
    onVoided();
  };

  return (
    <Dialog open={!!sale} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Void invoice {sale?.invoice_number}?</DialogTitle>
          <DialogDescription>
            Sale cancel ho jayegi: stock wapas aa jayega aur ye sale, is ki payments aur ledger entries
            har total aur report se nikal jayengi. Invoice ka record "Voided" ke saath baqi rahega.
            Ye wapas nahi hoga.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="void-reason">Wajah (reason)</Label>
          <Textarea
            id="void-reason"
            placeholder="Masalan: customer ne item wapas kar diya, ghalat entry…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={busy}>Rehne dein</Button>
          <Button variant="destructive" onClick={confirm} disabled={busy || !reason.trim()}>
            {busy ? "Void ho rahi hai…" : "Void karein"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default VoidSaleDialog;
