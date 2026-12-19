import { useState } from "react";
import { useNavigate } from "react-router-dom";
import UrlQueryChip, { useUrlQuery } from "@/components/shared/UrlQueryChip";
import { useBusinessData } from "@/hooks/useBusinessData";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { askDeleteReason, deleteWithReason } from "@/lib/audit";
import AppLayout from "@/components/layout/AppLayout";
import DataTable from "@/components/shared/DataTable";
import StatCard from "@/components/shared/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import { postAccountEntries } from "@/lib/accounting";
import { TOLA_TO_GRAM, RATTI_PER_GRAM, getLatestRate } from "@/lib/gold";
import { Plus, Trash2, Package, Archive, Receipt, Tag, TrendingUp, TrendingDown } from "lucide-react";

const Purchases = () => {
  const navigate = useNavigate();
  const { data: purchases, fetch: fetchPurchases } = useBusinessData("purchases");
  const { data: suppliers } = useBusinessData("suppliers");
  const { data: customers } = useBusinessData("customers");
  const { data: products, fetch: fetchProducts } = useBusinessData("products");
  const { data: categories } = useBusinessData("categories");
  const { data: ledgerEntries, fetch: fetchLedger } = useBusinessData("ledger_entries");
  const { data: expenseData, fetch: fetchExpenses } = useBusinessData("expenses");
  const { data: goldRates } = useBusinessData("gold_rates" as any);
  const { businessId } = useAuth();
  const { toast } = useToast();
  const latestRate: any = getLatestRate(goldRates as any[]);
  const [tolaRate, setTolaRate] = useState("");
  const [karat, setKarat] = useState<string>("22k");

  const applyKaratRate = (k: string) => {
    if (!latestRate) return;
    const map: Record<string, number> = {
      "24k": Number(latestRate.tola_24k) || 0,
      "22k": Number(latestRate.tola_22k) || 0,
      "21k": Number(latestRate.tola_21k) || 0,
      "18k": Number(latestRate.tola_18k) || 0,
    };
    const r = map[k] || 0;
    if (r > 0) setTolaRate(String(r));
  };

  // --- Create form ---
  const [open, setOpen] = useState(false);
  const [sourceType, setSourceType] = useState<"supplier" | "customer">("supplier");
  const [supplierId, setSupplierId] = useState("");
  const [formCustomerId, setFormCustomerId] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  // Defaults to today so a normal same-day purchase is unaffected; pick an
  // earlier date to backdate an old purchase being entered late.
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [items, setItems] = useState<any[]>([]);

  // --- Add-to-stock dialog ---
  const [stockDialogOpen, setStockDialogOpen] = useState(false);
  const [pendingPurchaseId, setPendingPurchaseId] = useState("");
  const [pendingItems, setPendingItems] = useState<any[]>([]);
  // category selected per NEW item (index → category_id)
  const [itemCategories, setItemCategories] = useState<Record<number, string>>({});

  // --- Edit dialog ---
  const [editOpen, setEditOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<any>(null);
  const [editPaidAmount, setEditPaidAmount] = useState("");
  const [editTotalAmount, setEditTotalAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editSourceType, setEditSourceType] = useState<"supplier" | "customer">("supplier");
  const [editSupplierId, setEditSupplierId] = useState("");
  const [editCustomerId, setEditCustomerId] = useState("");
  const [editSoldDate, setEditSoldDate] = useState("");

  // --- Sold dialog ---
  const [soldOpen, setSoldOpen] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState<any>(null);
  const [soldPrice, setSoldPrice] = useState("");
  const [soldToType, setSoldToType] = useState<"customer" | "vendor">("customer");
  const [soldToCustomerId, setSoldToCustomerId] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [soldNotes, setSoldNotes] = useState("");
  const [soldDate, setSoldDate] = useState(new Date().toISOString().split("T")[0]);

  // ─── Form helpers ────────────────────────────────────────────────────────────

  const addItem = () =>
    setItems([...items, { product_id: "", product_name: "", quantity: 1, weight: 0, weight_unit: "gram", kaat: 0, cost_weight: 0, unit_price: 0, total: 0 }]);

  const updateItem = (index: number, field: string, value: any) => {
    const updated = [...items];
    updated[index][field] = value;
    if (field === "product_id") {
      const prod = products.find((p: any) => p.id === value);
      if (prod) {
        updated[index].product_name = prod.name;
        updated[index].unit_price = Number(prod.price);
      }
    }
    // Typing a custom name clears the product link
    if (field === "product_name") {
      updated[index].product_id = "";
    }

    // Kaat auto-derives Cost Weight — the fine gold weight owed to the
    // supplier. Cost Weight (g) = (Weight / 96) x Kaat — Weight used exactly
    // as entered, no gram/ratti conversion (confirmed against the business's
    // own example: 3.010 / 96 x 90 = 2.821).
    if (Number(updated[index].kaat) > 0) {
      const w = parseFloat(String(updated[index].weight)) || 0;
      updated[index].cost_weight = (w / 96) * Number(updated[index].kaat);
    }

    // Price auto-calculates from Weight x today's gold rate, like Sales —
    // still overridable by typing directly when no rate is set.
    const rate = parseFloat(tolaRate) || 0;
    if (rate > 0 && (field === "weight" || field === "weight_unit") && Number(updated[index].weight) > 0) {
      const w = parseFloat(String(updated[index].weight)) || 0;
      const wg = updated[index].weight_unit === "ratti" ? w / RATTI_PER_GRAM : w;
      updated[index].unit_price = (wg / TOLA_TO_GRAM) * rate;
    }

    updated[index].total = updated[index].quantity * updated[index].unit_price;
    setItems(updated);
  };

  const recalcAllPrices = (rate: number) => {
    if (rate <= 0) return;
    setItems(items.map((item: any) => {
      const w = parseFloat(String(item.weight)) || 0;
      const wg = item.weight_unit === "ratti" ? w / RATTI_PER_GRAM : w;
      const unit_price = wg > 0 ? (wg / TOLA_TO_GRAM) * rate : item.unit_price;
      return { ...item, unit_price, total: item.quantity * unit_price };
    }));
  };

  // Auto round-off — a clean total (e.g. 12000 or 12100), not an odd figure
  // like 12038 from raw gold-weight math.
  const totalAmount = Math.round(items.reduce((sum: number, i: any) => sum + i.total, 0) / 100) * 100;
  const paid = parseFloat(paidAmount) || 0;

  const resetForm = () => {
    setItems([]);
    setSupplierId("");
    setFormCustomerId("");
    setPaidAmount("");
    setSourceType("supplier");
    setTolaRate("");
    setPurchaseDate(new Date().toISOString().slice(0, 10));
  };

  // ─── Create purchase ─────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!businessId || items.length === 0) return;
    if (items.some((i: any) => !i.product_name?.trim())) {
      toast({ title: "Missing product name", description: "Enter a name for each item.", variant: "destructive" });
      return;
    }
    const invoiceNumber = `PUR-${Date.now().toString(36).toUpperCase()}`;
    const paymentStatus = paid >= totalAmount ? "full" : paid > 0 ? "partial" : "unpaid";

    // Backdating an old purchase: keep today's time-of-day but swap in the
    // chosen date, built from local Y/M/D (not `new Date("YYYY-MM-DD")`,
    // which parses as UTC midnight and can shift a day off in local time).
    let createdAt: string | undefined;
    if (purchaseDate) {
      const now = new Date();
      const [y, m, d] = purchaseDate.split("-").map(Number);
      createdAt = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds()).toISOString();
    }

    const { data: purchase, error } = await (supabase.from("purchases") as any)
      .insert({
        business_id: businessId,
        supplier_id: sourceType === "supplier" ? supplierId || null : null,
        invoice_number: invoiceNumber,
        total_amount: totalAmount,
        paid_amount: paid,
        payment_status: paymentStatus,
        ...(createdAt ? { created_at: createdAt } : {}),
      })
      .select()
      .single();

    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }

    // Only the columns purchase_items actually has — kaat/cost_weight live in
    // client state (pendingItems) for the Add-to-Stock step right after this,
    // not persisted here, so this insert never breaks on a missing column.
    await (supabase.from("purchase_items") as any).insert(
      items.map((item: any) => ({
        purchase_id: purchase.id,
        product_id: item.product_id || null,
        product_name: item.product_name,
        quantity: item.quantity,
        weight: item.weight,
        weight_unit: item.weight_unit,
        unit_price: item.unit_price,
        total: item.total,
      }))
    );

    // Customer purchase (shop buying an item FROM the customer, e.g. a trade-in/
    // exchange): the shop now owes the customer for it, so this must be a
    // CREDIT — same convention as supplier purchases (credit = we owe them).
    // Paying them back reduces that, so it's a debit, mirroring a Sale's debit
    // (customer owes shop) / payment-credit pattern in reverse. This is what
    // lets a trade-in and a subsequent Sale net out correctly on the same
    // customer's ledger instead of both looking like separate amounts owed
    // to the shop.
    // description = "CUST_PURCHASE:<purchaseId>" so we can find which customer bought what.
    if (sourceType === "customer" && formCustomerId) {
      await (supabase.from("ledger_entries") as any).insert({
        business_id: businessId,
        entry_type: "customer",
        reference_id: formCustomerId,
        description: `CUST_PURCHASE:${purchase.id}`,
        debit: 0,
        credit: totalAmount,
        balance: 0,
      });
      if (paid > 0) {
        await (supabase.from("ledger_entries") as any).insert({
          business_id: businessId, entry_type: "customer", reference_id: formCustomerId,
          description: `Paid to customer for ${invoiceNumber}`, debit: paid, credit: 0, balance: 0,
        });
      }
    }

    // What we owe the supplier is always GOLD (Kaat-derived Cost Weight),
    // never PKR — same convention as Sales' drop-ship. total_amount/paid on
    // the purchases row still records the PKR value for this shop's own
    // bookkeeping (Purchases list, Chart of Accounts Cash/Payable), but the
    // supplier ledger — what Payables/Ledger actually show as owed — is
    // gold-only.
    if (sourceType === "supplier" && supplierId) {
      const totalCostWeightG = items.reduce((s: number, it: any) => s + (Number(it.cost_weight) || 0) * (parseFloat(String(it.quantity)) || 1), 0);
      if (totalCostWeightG > 0) {
        await (supabase.from("ledger_entries") as any).insert({
          business_id: businessId, entry_type: "supplier", reference_id: supplierId,
          description: `Purchase ${invoiceNumber} (${totalCostWeightG.toFixed(3)}g gold owed)`,
          debit: 0, credit: 0, gold_debit: 0, gold_credit: totalCostWeightG, balance: 0,
        });
      }
    }

    // Chart of Accounts: cost of goods acquired, against whatever was paid
    // now (Cash) and whatever's still owed (Accounts Payable) — same shape
    // whether the item came from a supplier or a customer trade-in.
    postAccountEntries(businessId, `Purchase ${invoiceNumber}`, [
      { account: "GOLD_PURCHASE", debit: totalAmount },
      { account: "CASH", credit: paid },
      { account: "PAYABLE", credit: totalAmount - paid },
    ]);

    setPendingPurchaseId(purchase.id);
    setPendingItems([...items]);
    setOpen(false);
    resetForm();
    setStockDialogOpen(true);
  };

  // ─── Stock decision ──────────────────────────────────────────────────────────

  const handleStockDecision = async (addToStock: boolean) => {
    if (addToStock) {
      for (let i = 0; i < pendingItems.length; i++) {
        const item = pendingItems[i];
        if (item.product_id) {
          // Existing product — just increment stock
          const prod = products.find((p: any) => p.id === item.product_id);
          if (prod) {
            await (supabase.from("products") as any)
              .update({ stock_quantity: Number(prod.stock_quantity) + item.quantity })
              .eq("id", item.product_id);
          }
        } else if (item.product_name?.trim()) {
          // New product typed manually — create it with the selected category.
          // Weight goes on the product's own weight fields; Cost Weight (the
          // Kaat-derived fine gold weight) goes on cost_weight, same split as
          // the product form itself.
          const categoryId = itemCategories[i] || null;
          const weightVal = Number(item.weight) || null;
          await (supabase.from("products") as any).insert({
            business_id: businessId,
            name: item.product_name.trim(),
            price: item.unit_price,
            stock_quantity: item.quantity,
            category_id: categoryId,
            weight: weightVal,
            weight_value: weightVal,
            weight_unit: item.weight_unit || "gram",
            gross_weight: weightVal,
            cost_weight: Number(item.cost_weight) || null,
          });
        }
      }
    }
    setStockDialogOpen(false);
    setItemCategories({});
    toast({ title: addToStock ? "Items added to inventory" : "Transaction recorded (no stock change)" });
    fetchPurchases();
    fetchProducts();
  };

  // ─── Edit ────────────────────────────────────────────────────────────────────

  const handleEdit = async () => {
    if (!editingPurchase) return;
    const newTotal = parseFloat(editTotalAmount) || 0;
    // Supplier purchases settle in gold only — paid_amount stays whatever it
    // already was (0, normally); only customer/other purchases track a real
    // PKR paid amount here.
    const newPaid = editSourceType === "supplier" ? Number(editingPurchase.paid_amount) : (parseFloat(editPaidAmount) || 0);
    const paymentStatus = newPaid >= newTotal ? "full" : newPaid > 0 ? "partial" : "unpaid";

    // Backdating: keep the original time-of-day, only swap the date, built
    // from local Y/M/D (not `new Date("YYYY-MM-DD")`, which parses as UTC
    // midnight and can shift a day off in local time zones).
    let createdAt: string | undefined;
    if (editDate) {
      const original = new Date(editingPurchase.created_at);
      const [y, m, d] = editDate.split("-").map(Number);
      createdAt = new Date(y, m - 1, d, original.getHours(), original.getMinutes(), original.getSeconds()).toISOString();
    }

    const { error } = await (supabase.from("purchases") as any)
      .update({
        total_amount: newTotal,
        paid_amount: newPaid,
        payment_status: paymentStatus,
        supplier_id: editSourceType === "supplier" ? (editSupplierId || null) : null,
        ...(createdAt ? { created_at: createdAt } : {}),
      })
      .eq("id", editingPurchase.id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }

    // Keep the linked ledger entry (what tracks the actual debt) in sync —
    // otherwise the old supplier/customer or the old amount would still show
    // up on Payables/Receivables/that party's ledger even though the
    // purchase record itself now points elsewhere.
    if (editSourceType === "supplier") {
      const oldSupplierId = editingPurchase.supplier_id;
      if (editSupplierId && editSupplierId !== oldSupplierId) {
        await (supabase.from("ledger_entries") as any)
          .update({ reference_id: editSupplierId })
          .eq("business_id", businessId)
          .eq("entry_type", "supplier")
          .ilike("description", `%${editingPurchase.invoice_number}%`);
      }
    } else {
      const src = getSource(editingPurchase);
      const hadCustomerLedger = src.type === "customer" && !!src.id;
      if (hadCustomerLedger) {
        await (supabase.from("ledger_entries") as any)
          .update({
            credit: newTotal,
            ...(editCustomerId && editCustomerId !== src.id ? { reference_id: editCustomerId } : {}),
          })
          .eq("business_id", businessId)
          .eq("description", `CUST_PURCHASE:${editingPurchase.id}`);
      } else if (editCustomerId) {
        // No customer was linked at creation (e.g. it was recorded without
        // picking one) — now that one's been set, add the ledger entry that
        // should have existed from the start.
        await (supabase.from("ledger_entries") as any).insert({
          business_id: businessId, entry_type: "customer", reference_id: editCustomerId,
          description: `CUST_PURCHASE:${editingPurchase.id}`, debit: 0, credit: newTotal, balance: 0,
        });
      }
    }

    // If this purchase was resold, let the resale's own date be corrected
    // here too — same fix as the Sold dialog no longer hardcoding "today".
    const resale = getResale(editingPurchase.id);
    if (resale && editSoldDate && editSoldDate !== resale.date) {
      await (supabase.from("expenses") as any)
        .update({ date: editSoldDate })
        .eq("id", resale.id);
    }

    toast({ title: "Purchase updated" });
    setEditOpen(false);
    fetchPurchases();
    fetchLedger();
    fetchExpenses();
  };

  // ─── Delete ──────────────────────────────────────────────────────────────────

  const handleDelete = async (purchase: any) => {
    const resale = getResale(purchase.id);
    const warning = resale
      ? "Delete this purchase record? This removes the stock it added, its ledger entries, AND the resale recorded against it (Sold Price/Profit) — that resale can't be recovered."
      : "Delete this purchase record? This removes the stock it added and its ledger entries.";
    const reason = askDeleteReason(warning);
    if (!reason) return;
    const { data: purchaseItems } = await (supabase.from("purchase_items") as any)
      .select("*").eq("purchase_id", purchase.id);
    if (purchaseItems) {
      for (const item of purchaseItems) {
        if (item.product_id) {
          const prod = products.find((p: any) => p.id === item.product_id);
          if (prod && Number(prod.stock_quantity) > 0) {
            await (supabase.from("products") as any)
              .update({ stock_quantity: Math.max(0, Number(prod.stock_quantity) - item.quantity) })
              .eq("id", item.product_id);
          }
        }
      }
    }

    // Remove the ledger entries this purchase created. Supplier-source purchases
    // and their payment both reference the invoice number in their description;
    // customer-source purchases instead tag the debit entry as "CUST_PURCHASE:<id>".
    await (supabase.from("ledger_entries") as any)
      .delete()
      .eq("business_id", businessId)
      .ilike("description", `%${purchase.invoice_number}%`);
    await (supabase.from("ledger_entries") as any)
      .delete()
      .eq("business_id", businessId)
      .eq("description", `CUST_PURCHASE:${purchase.id}`);

    // A purchase that was already resold has a linked expenses row
    // (category="purchase_resale") — without this, deleting the purchase
    // leaves that resale dangling forever (it shows up in resale totals
    // with no purchase to point back to).
    if (resale) {
      await (supabase.from("expenses") as any).delete().eq("id", resale.id);
    }

    // purchase_items and payments cascade-delete with the purchase automatically
    const { error: delErr } = await deleteWithReason("purchases", purchase.id, reason);
    if (delErr) { toast({ title: "Error deleting purchase", description: delErr.message, variant: "destructive" }); return; }
    toast({ title: "Purchase deleted", description: "Stock and ledger entries reversed." });
    fetchPurchases();
    fetchExpenses();
  };

  // ─── Sold ────────────────────────────────────────────────────────────────────
  // Stored in expenses table (category='purchase_resale') — no CHECK constraint on category field.
  // amount = sold price (revenue), profit stored in description JSON.

  const handleSold = async () => {
    if (!selectedPurchase || !soldPrice) return;
    const soldPriceNum = parseFloat(soldPrice);
    const profit = soldPriceNum - Number(selectedPurchase.total_amount);
    const buyerName = soldToType === "customer"
      ? customers.find((c: any) => c.id === soldToCustomerId)?.name || "Customer"
      : vendorName;

    const { error } = await (supabase.from("expenses") as any).insert({
      business_id: businessId,
      category: "purchase_resale",
      amount: soldPriceNum,
      date: soldDate || new Date().toISOString().split("T")[0],
      description: JSON.stringify({
        purchase_id: selectedPurchase.id,
        profit,
        sold_to: soldToType,
        buyer_name: buyerName,
        customer_id: soldToType === "customer" ? soldToCustomerId || null : null,
        vendor_name: soldToType === "vendor" ? vendorName || null : null,
        notes: soldNotes || null,
      }),
    });

    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }

    // Chart of Accounts: cash comes in for the sold price, recognized as
    // revenue -- the original purchase cost is already posted as
    // GOLD_PURCHASE when the purchase itself was created, so this alone
    // is what makes the resale's profit/loss show up in the trial balance.
    postAccountEntries(businessId, `Resale of ${selectedPurchase.invoice_number} to ${buyerName}`, [
      { account: "CASH", debit: soldPriceNum },
      { account: "GOLD_SALES", credit: soldPriceNum },
    ]);

    toast({
      title: `Sale recorded! ${profit >= 0 ? "Profit" : "Loss"}: ${formatCurrency(Math.abs(profit))}`,
      description: profit >= 0 ? "Profitable transaction" : "Sold below purchase cost",
    });
    setSoldOpen(false);
    setSoldPrice("");
    setSoldToType("customer");
    setSoldToCustomerId("");
    setVendorName("");
    setSoldNotes("");
    setSoldDate(new Date().toISOString().split("T")[0]);
    fetchExpenses();
  };

  // ─── Display helpers ─────────────────────────────────────────────────────────

  // Find which customer this purchase was bought from (via ledger_entries lookup)
  const getSource = (purchase: any) => {
    const custLedger = ledgerEntries.find(
      (e: any) => e.description === `CUST_PURCHASE:${purchase.id}`
    );
    if (custLedger) {
      const customer = customers.find((c: any) => c.id === custLedger.reference_id);
      return { type: "customer" as const, name: customer?.name || "Customer", id: customer?.id || null };
    }
    const supplier = suppliers.find((s: any) => s.id === purchase.supplier_id);
    return { type: "supplier" as const, name: supplier?.name || "-", id: supplier?.id || null };
  };

  // Find the resale expense record for a given purchase
  const getResale = (purchaseId: string) =>
    expenseData.find((e: any) => {
      if (e.category !== "purchase_resale") return false;
      try { return JSON.parse(e.description || "{}").purchase_id === purchaseId; } catch { return false; }
    });

  const parseResaleProfit = (expense: any): number => {
    try { return JSON.parse(expense.description || "{}").profit || 0; } catch { return 0; }
  };

  // ─── Date filter ────────────────────────────────────────────────────────────
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  // Local calendar-day boundaries (not `new Date("2026-08-01")`, which
  // parses as UTC midnight and can shift the window off by the local UTC
  // offset, dropping rows right at the edges of the range).
  const startOfDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 0, 0, 0, 0); };
  const endOfDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999); };
  const inDateRange = (dateStr?: string) => {
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (dateFrom && d < startOfDay(dateFrom)) return false;
    if (dateTo && d > endOfDay(dateTo)) return false;
    return true;
  };
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [urlQ, clearUrlQ] = useUrlQuery();
  const filteredPurchases = ((dateFrom || dateTo) ? purchases.filter((p: any) => inDateRange(p.created_at)) : purchases)
    .filter((p: any) => !urlQ || String(p.invoice_number || "").toLowerCase().includes(urlQ.toLowerCase()))
    .slice()
    .sort((a: any, b: any) => {
      const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sortOrder === "asc" ? diff : -diff;
    });

  // ─── Summary cards ──────────────────────────────────────────────────────────
  const resalesAll = expenseData.filter((e: any) => e.category === "purchase_resale");
  const resales = (dateFrom || dateTo) ? resalesAll.filter((e: any) => inDateRange(e.date || e.created_at)) : resalesAll;
  const totalPurchaseAmount = filteredPurchases.reduce((sum: number, p: any) => sum + Number(p.total_amount || 0), 0);
  const totalPaidAmount = filteredPurchases.reduce((sum: number, p: any) => sum + Number(p.paid_amount || 0), 0);
  const totalSoldPrice = resales.reduce((sum: number, e: any) => sum + Number(e.amount || 0), 0);
  const totalProfitInPurchase = resales.reduce((sum: number, e: any) => sum + parseResaleProfit(e), 0);

  const profitPreview = soldPrice && selectedPurchase
    ? parseFloat(soldPrice) - Number(selectedPurchase.total_amount)
    : null;

  // ─── Table columns ───────────────────────────────────────────────────────────

  const columns = [
    { key: "invoice_number", label: "Invoice #" },
    {
      key: "supplier_id", label: "From",
      render: (_: any, row: any) => {
        const src = getSource(row);
        // Customer purchases open the customer's detail/ledger page;
        // supplier purchases open that supplier's ledger.
        const goToLedger = () => {
          if (!src.id) return;
          if (src.type === "customer") navigate(`/customers/${src.id}`);
          else navigate(`/ledger?tab=supplier&id=${src.id}`);
        };
        return (
          <span className="flex flex-col leading-tight">
            <span className={`text-xs font-semibold ${src.type === "customer" ? "text-blue-600" : "text-muted-foreground"}`}>
              {src.type === "customer" ? "Customer" : "Supplier"}
            </span>
            {src.id ? (
              <button
                type="button"
                className="text-sm text-primary hover:underline underline-offset-2 text-left font-medium"
                onClick={(e) => { e.stopPropagation(); goToLedger(); }}
              >
                {src.name} ↗
              </button>
            ) : (
              <span className="text-sm">{src.name}</span>
            )}
          </span>
        );
      },
    },
    { key: "total_amount", label: "Amount", render: (v: number) => formatCurrency(v) },
    { key: "paid_amount", label: "Paid", render: (v: number) => formatCurrency(v) },
    {
      key: "payment_status", label: "Status",
      render: (v: string) => (
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
          v === "full" ? "bg-success/10 text-success"
          : v === "partial" ? "bg-warning/10 text-warning"
          : "bg-destructive/10 text-destructive"
        }`}>{v}</span>
      ),
    },
    {
      key: "sold_price", label: "Sold Price",
      render: (_: any, row: any) => {
        const resale = getResale(row.id);
        if (!resale) return <span className="text-xs text-muted-foreground">—</span>;
        return <span className="text-xs font-semibold">{formatCurrency(Number(resale.amount))}</span>;
      },
    },
    {
      key: "profit", label: "Profit",
      render: (_: any, row: any) => {
        const resale = getResale(row.id);
        if (!resale) return <span className="text-xs text-muted-foreground">—</span>;
        const profit = parseResaleProfit(resale);
        return (
          <span className={`text-xs font-semibold ${profit >= 0 ? "text-success" : "text-destructive"}`}>
            {profit >= 0 ? "+" : ""}{formatCurrency(profit)}
          </span>
        );
      },
    },
    { key: "created_at", label: "Date", render: (v: string) => new Date(v).toLocaleDateString() },
  ];

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <AppLayout>
      <div className="space-y-4 animate-fade-in">

        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Purchases</h1>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus className="w-4 h-4" /> New Purchase</Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Create Purchase Invoice</DialogTitle></DialogHeader>
              <div className="space-y-4">

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label>Purchase From</Label>
                    <div className="flex gap-2">
                      <Button type="button" size="sm"
                        variant={sourceType === "supplier" ? "default" : "outline"}
                        onClick={() => { setSourceType("supplier"); setPaidAmount(""); }}>Supplier</Button>
                      <Button type="button" size="sm"
                        variant={sourceType === "customer" ? "default" : "outline"}
                        onClick={() => setSourceType("customer")}>Customer</Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Purchase Date</Label>
                    <Input
                      type="date"
                      value={purchaseDate}
                      onChange={e => setPurchaseDate(e.target.value)}
                      title="Purchase Date"
                    />
                  </div>
                </div>

                {sourceType === "supplier" ? (
                  <Select value={supplierId} onValueChange={setSupplierId}>
                    <SelectTrigger><SelectValue placeholder="Select Supplier (optional)" /></SelectTrigger>
                    <SelectContent>
                      {suppliers.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Select value={formCustomerId} onValueChange={setFormCustomerId}>
                    <SelectTrigger><SelectValue placeholder="Select Customer" /></SelectTrigger>
                    <SelectContent>
                      {customers.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}{c.phone ? ` — ${c.phone}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {latestRate && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                    <div className="font-semibold mb-1">Latest Gold Rate — pick one to auto-fill price:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { k: "24k", label: `24K ${formatCurrency(latestRate.tola_24k)}` },
                        { k: "22k", label: `22K ${formatCurrency(latestRate.tola_22k)}` },
                        { k: "21k", label: `21K ${formatCurrency(latestRate.tola_21k)}` },
                        { k: "18k", label: `18K ${formatCurrency(latestRate.tola_18k)}` },
                      ].map(o => (
                        <Button key={o.k} type="button" size="sm" variant={karat === o.k ? "default" : "outline"} className="h-7 text-[11px]"
                          onClick={() => { setKarat(o.k); applyKaratRate(o.k); recalcAllPrices(({ "24k": Number(latestRate.tola_24k), "22k": Number(latestRate.tola_22k), "21k": Number(latestRate.tola_21k), "18k": Number(latestRate.tola_18k) } as any)[o.k] || 0); }}>
                          {o.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <Input
                  placeholder="1 Tola Gold Rate (PKR) — auto from selection or enter custom"
                  type="number"
                  value={tolaRate}
                  onChange={e => { setTolaRate(e.target.value); recalcAllPrices(parseFloat(e.target.value) || 0); }}
                />

                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <h3 className="font-medium text-sm">Items</h3>
                    <Button type="button" variant="outline" size="sm" onClick={addItem}>
                      <Plus className="w-3 h-3 mr-1" /> Add Item
                    </Button>
                  </div>
                  {items.map((item: any, i: number) => (
                    <div key={i} className="border rounded-lg p-3 space-y-2 bg-muted/20">
                      <div className="flex gap-2 items-center">
                        {/* Product name — always editable, type freely or auto-filled by dropdown */}
                        <Input
                          className="flex-1"
                          placeholder="Product name (type directly)"
                          value={item.product_name}
                          onChange={e => updateItem(i, "product_name", e.target.value)}
                        />
                        <Button variant="ghost" size="icon"
                          onClick={() => setItems(items.filter((_: any, idx: number) => idx !== i))}>
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                      {/* Optional: pick from existing products to auto-fill name + price */}
                      {products.length > 0 && (
                        <Select value={item.product_id} onValueChange={v => updateItem(i, "product_id", v)}>
                          <SelectTrigger className="h-8 text-xs text-muted-foreground">
                            <SelectValue placeholder="Or pick from existing products (auto-fills price)" />
                          </SelectTrigger>
                          <SelectContent>
                            {products.map((p: any) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} — {formatCurrency(p.price)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      <div className="flex gap-2 items-center">
                        <div className="flex-1">
                          <p className="text-xs text-muted-foreground mb-1">Qty</p>
                          <Input type="number" placeholder="1" value={item.quantity}
                            onChange={e => updateItem(i, "quantity", parseFloat(e.target.value) || 0)} />
                        </div>
                        <div className="flex-[1.4]">
                          <p className="text-xs text-muted-foreground mb-1">Weight</p>
                          <div className="flex gap-1">
                            <Input type="number" step="0.001" placeholder="0" className="flex-1" value={item.weight || ""}
                              onChange={e => updateItem(i, "weight", parseFloat(e.target.value) || 0)} />
                            <Tabs value={item.weight_unit || "gram"} onValueChange={v => updateItem(i, "weight_unit", v)}>
                              <TabsList className="h-9">
                                <TabsTrigger value="gram" className="text-xs px-2">g</TabsTrigger>
                                <TabsTrigger value="ratti" className="text-xs px-2">r</TabsTrigger>
                              </TabsList>
                            </Tabs>
                          </div>
                        </div>
                        <div className="flex-1">
                          <p className="text-xs text-muted-foreground mb-1">Unit Price</p>
                          <Input type="number" placeholder="0" value={item.unit_price}
                            onChange={e => updateItem(i, "unit_price", parseFloat(e.target.value) || 0)} />
                        </div>
                        <div className="flex-1">
                          <p className="text-xs text-muted-foreground mb-1">Total</p>
                          <p className="font-semibold text-sm pt-2">{formatCurrency(item.total)}</p>
                        </div>
                      </div>
                      {sourceType === "supplier" && (
                        <div className="grid grid-cols-2 gap-2 items-end bg-amber-50/50 p-2 rounded border border-amber-200">
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Kaat (e.g. 90)</p>
                            <Input type="number" step="0.01" placeholder="0" value={item.kaat || ""}
                              onChange={e => updateItem(i, "kaat", parseFloat(e.target.value) || 0)} />
                          </div>
                          {Number(item.kaat) > 0 && (
                            <p className="text-xs text-amber-800">
                              Cost Weight (auto): <strong>{Number(item.cost_weight || 0).toFixed(4)}g</strong>
                              <br />Owed to supplier: {(Number(item.cost_weight || 0) * (item.quantity || 1)).toFixed(3)}g gold
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>Total</span><span>{formatCurrency(totalAmount)}</span>
                  </div>
                  {sourceType === "supplier" ? (
                    <p className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
                      Supplier purchases settle in gold only — no PKR payment is tracked here. See the Kaat/Cost Weight owed above.
                    </p>
                  ) : (
                    <Input placeholder="Paid Amount" type="number" value={paidAmount}
                      onChange={e => setPaidAmount(e.target.value)} />
                  )}
                </div>

                <Button className="w-full" onClick={handleSubmit} disabled={items.length === 0}>
                  Create Purchase
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Label className="text-sm text-muted-foreground">Date range</Label>
          <Input type="date" className="w-auto" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
          <span className="text-muted-foreground text-sm">→</span>
          <Input type="date" className="w-auto" value={dateTo} onChange={e => setDateTo(e.target.value)} />
          {(dateFrom || dateTo) && (
            <Button variant="ghost" size="sm" onClick={() => { setDateFrom(""); setDateTo(""); }}>Clear</Button>
          )}
          <Select value={sortOrder} onValueChange={(v: any) => setSortOrder(v)}>
            <SelectTrigger className="w-auto min-w-[9.5rem]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">Newest first</SelectItem>
              <SelectItem value="asc">Oldest first</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <StatCard title="Total Purchase" value={formatCurrency(totalPurchaseAmount)} subtitle={`${filteredPurchases.length} transaction${filteredPurchases.length === 1 ? "" : "s"}`} icon={Receipt} gradient="purple" />
          <StatCard title="Total Sold Price" value={formatCurrency(totalSoldPrice)} subtitle={`${resales.length} resale${resales.length === 1 ? "" : "s"}`} icon={Tag} gradient="teal" />
          <StatCard title="Total Profit in Purchase" value={formatCurrency(totalProfitInPurchase)} icon={totalProfitInPurchase >= 0 ? TrendingUp : TrendingDown} gradient={totalProfitInPurchase >= 0 ? "green" : "red"} />
        </div>

        <p className="text-xs text-muted-foreground">
          Showing {filteredPurchases.length} row{filteredPurchases.length === 1 ? "" : "s"}
        </p>

        <UrlQueryChip q={urlQ} onClear={clearUrlQ} count={filteredPurchases.length} />
        <DataTable
          columns={columns}
          data={filteredPurchases}
          totals={{
            total_amount: formatCurrency(totalPurchaseAmount),
            paid_amount: formatCurrency(totalPaidAmount),
            sold_price: formatCurrency(totalSoldPrice),
            profit: formatCurrency(totalProfitInPurchase),
          }}
          onEdit={(row) => {
            const src = getSource(row);
            setEditingPurchase(row);
            setEditPaidAmount(String(row.paid_amount));
            setEditTotalAmount(String(row.total_amount));
            setEditDate(new Date(row.created_at).toISOString().slice(0, 10));
            setEditSourceType(src.type);
            setEditSupplierId(src.type === "supplier" ? (src.id || "") : "");
            setEditCustomerId(src.type === "customer" ? (src.id || "") : "");
            const resale = getResale(row.id);
            setEditSoldDate(resale?.date || "");
            setEditOpen(true);
          }}
          onDelete={handleDelete}
          onSell={(row) => {
            setSelectedPurchase(row);
            setSoldPrice("");
            setSoldToType("customer");
            setSoldToCustomerId("");
            setVendorName("");
            setSoldNotes("");
            setSoldDate(new Date().toISOString().split("T")[0]);
            setSoldOpen(true);
          }}
        />

        {/* ── Add-to-stock dialog ── */}
        <Dialog open={stockDialogOpen} onOpenChange={() => {}}>
          <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Add Items to Inventory?</DialogTitle></DialogHeader>

            {/* Items summary with category picker for new (custom-name) products */}
            <div className="space-y-2">
              {pendingItems.map((item: any, i: number) => (
                <div key={i} className="rounded-lg border p-3 space-y-2 bg-muted/20">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">{item.product_name || "—"}</span>
                    <span className="text-xs text-muted-foreground">Qty: {item.quantity}</span>
                  </div>
                  {item.product_id ? (
                    <p className="text-xs text-success">Already in products — stock will be updated</p>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">New product — select a category (optional):</p>
                      <Select
                        value={itemCategories[i] || ""}
                        onValueChange={v => setItemCategories(prev => ({ ...prev, [i]: v }))}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="No category" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((c: any) => (
                            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex gap-3 pt-2">
              <Button className="flex-1 gap-2" onClick={() => handleStockDecision(true)}>
                <Package className="w-4 h-4" /> Add to Stock
              </Button>
              <Button variant="outline" className="flex-1 gap-2" onClick={() => handleStockDecision(false)}>
                <Archive className="w-4 h-4" /> Just Record
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* ── Edit dialog ── */}
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>Update Purchase</DialogTitle></DialogHeader>
            {editingPurchase && (
              <div className="space-y-3">
                <div className="bg-muted/50 rounded-lg p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Invoice</span>
                    <span className="font-medium">{editingPurchase.invoice_number}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>{editSourceType === "supplier" ? "Supplier" : "Customer"}</Label>
                  {editSourceType === "supplier" ? (
                    <Select value={editSupplierId} onValueChange={setEditSupplierId}>
                      <SelectTrigger><SelectValue placeholder="Select Supplier (optional)" /></SelectTrigger>
                      <SelectContent>
                        {suppliers.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Select value={editCustomerId} onValueChange={setEditCustomerId}>
                      <SelectTrigger><SelectValue placeholder="Select Customer (optional)" /></SelectTrigger>
                      <SelectContent>
                        {customers.map((c: any) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}{c.phone ? ` — ${c.phone}` : ""}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="space-y-1">
                  <Label>Purchase Date</Label>
                  <Input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} />
                </div>

                <div className="space-y-1">
                  <Label>Total Amount</Label>
                  <Input type="number" value={editTotalAmount}
                    onChange={e => setEditTotalAmount(e.target.value)} />
                </div>

                {editSourceType === "supplier" ? (
                  <p className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
                    Supplier purchases settle in gold only — no PKR payment to edit here. Check the supplier's ledger for gold owed.
                  </p>
                ) : (
                  <div className="space-y-1">
                    <Label>Paid Amount</Label>
                    <Input type="number" value={editPaidAmount}
                      onChange={e => setEditPaidAmount(e.target.value)} />
                  </div>
                )}

                {editSoldDate && (
                  <div className="space-y-1">
                    <Label>Sold Date</Label>
                    <Input type="date" value={editSoldDate} onChange={e => setEditSoldDate(e.target.value)} />
                    <p className="text-xs text-muted-foreground">This purchase was resold — correct the resale date here.</p>
                  </div>
                )}

                <Button className="w-full" onClick={handleEdit}>Update</Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* ── Sold dialog ── */}
        <Dialog open={soldOpen} onOpenChange={setSoldOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>Record Sale of Purchased Item</DialogTitle></DialogHeader>
            {selectedPurchase && (
              <div className="space-y-4">

                <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Invoice</span>
                    <span className="font-medium">{selectedPurchase.invoice_number}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Purchase Cost</span>
                    <span className="font-medium">{formatCurrency(selectedPurchase.total_amount)}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>Sold Price</Label>
                  <Input type="number" placeholder="Enter sold price" value={soldPrice}
                    onChange={e => setSoldPrice(e.target.value)} />
                  {soldPrice && profitPreview !== null && (
                    <p className={`text-xs font-medium ${profitPreview >= 0 ? "text-success" : "text-destructive"}`}>
                      {profitPreview >= 0 ? "Profit" : "Loss"}: {formatCurrency(Math.abs(profitPreview))}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label>Sold Date</Label>
                  <Input type="date" value={soldDate} onChange={e => setSoldDate(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label>Sold To</Label>
                  <div className="flex gap-2">
                    <Button type="button" size="sm"
                      variant={soldToType === "customer" ? "default" : "outline"}
                      onClick={() => setSoldToType("customer")}>Customer</Button>
                    <Button type="button" size="sm"
                      variant={soldToType === "vendor" ? "default" : "outline"}
                      onClick={() => setSoldToType("vendor")}>Other Vendor</Button>
                  </div>
                </div>

                {soldToType === "customer" ? (
                  <div className="space-y-1">
                    <Label>Customer</Label>
                    <Select value={soldToCustomerId} onValueChange={setSoldToCustomerId}>
                      <SelectTrigger><SelectValue placeholder="Select Customer (optional)" /></SelectTrigger>
                      <SelectContent>
                        {customers.map((c: any) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label>Vendor Name</Label>
                    <Input placeholder="Enter vendor name" value={vendorName}
                      onChange={e => setVendorName(e.target.value)} />
                  </div>
                )}

                <div className="space-y-1">
                  <Label>Notes (optional)</Label>
                  <Input placeholder="Any notes..." value={soldNotes}
                    onChange={e => setSoldNotes(e.target.value)} />
                </div>

                <Button className="w-full" onClick={handleSold} disabled={!soldPrice}>
                  Record Sale
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

      </div>
    </AppLayout>
  );
};

export default Purchases;
