import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import UrlQueryChip, { useUrlQuery } from "@/components/shared/UrlQueryChip";
import { useBusinessData } from "@/hooks/useBusinessData";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import AppLayout from "@/components/layout/AppLayout";
import DataTable from "@/components/shared/DataTable";
import ImageUpload from "@/components/shared/ImageUpload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatCurrency } from "@/lib/currency";
import { Plus, Printer, Download, Upload } from "lucide-react";
import { KARAT_TABLE, fineWeight } from "@/lib/gold";
import { toCSV, parseCSV, downloadCSV } from "@/lib/csv";

const IMPORT_HEADERS = ["Name", "Category", "Price", "Stock Quantity", "Purity Karat", "Gross Weight (g)", "Net Weight (g)", "Cost Weight (g)", "Serial Number"];

const Products = () => {
  const navigate = useNavigate();
  const { data, create, update, remove, fetch: refetchProducts } = useBusinessData("products");
  const { data: categories } = useBusinessData("categories");
  const { businessId } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState("all");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    name: "", category_id: "", price: "", weight_value: "", weight_unit: "gram", stock_quantity: "", image_url: "",
    purity_karat: "", gross_weight: "", net_weight: "", serial_number: "", cost_weight: "",
  });

  const [urlQ, clearUrlQ] = useUrlQuery();
  const qLower = urlQ.toLowerCase();
  const filteredData = data
    .filter((p: any) => !qLower || [p.name, p.serial_number].some((v) => String(v || "").toLowerCase().includes(qLower)))
    .filter((p: any) => categoryFilter === "all" || p.category_id === categoryFilter)
    .filter((p: any) => {
      if (stockFilter === "in") return Number(p.stock_quantity) > 0;
      if (stockFilter === "sold") return Number(p.stock_quantity) <= 0;
      return true;
    });

  const handleExport = () => {
    const rows = filteredData.map((p: any) => [
      p.name,
      categories.find((c: any) => c.id === p.category_id)?.name || "",
      p.price ?? "",
      p.stock_quantity ?? "",
      p.purity_karat ?? "",
      p.gross_weight ?? "",
      p.net_weight ?? "",
      p.cost_weight ?? "",
      p.serial_number ?? "",
    ]);
    downloadCSV(`products-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(IMPORT_HEADERS, rows));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !businessId) return;
    setImporting(true);
    try {
      const text = await file.text();
      const allRows = parseCSV(text);
      if (allRows.length < 2) {
        toast({ title: "Empty file", description: "CSV mein header ke ilawa koi row nahi mili.", variant: "destructive" });
        return;
      }
      const [header, ...dataRows] = allRows;
      const idx = (name: string) => header.findIndex(h => h.trim().toLowerCase() === name.toLowerCase());
      const iName = idx("Name"), iCategory = idx("Category"), iPrice = idx("Price"), iStock = idx("Stock Quantity"),
        iKarat = idx("Purity Karat"), iGross = idx("Gross Weight (g)"), iNet = idx("Net Weight (g)"),
        iCost = idx("Cost Weight (g)"), iSerial = idx("Serial Number");

      if (iName < 0) {
        toast({ title: "Invalid CSV", description: `A "Name" column is required. Expected headers: ${IMPORT_HEADERS.join(", ")}`, variant: "destructive" });
        return;
      }

      let success = 0, failed = 0;
      for (const r of dataRows) {
        const name = (r[iName] || "").trim();
        if (!name) continue;
        const categoryName = iCategory >= 0 ? (r[iCategory] || "").trim() : "";
        const category = categoryName ? categories.find((c: any) => c.name.toLowerCase() === categoryName.toLowerCase()) : null;
        const grossWeight = iGross >= 0 && r[iGross] ? parseFloat(r[iGross]) : null;
        const karatValue = iKarat >= 0 && r[iKarat] ? parseInt(r[iKarat]) : null;
        const netWeight = iNet >= 0 && r[iNet] ? parseFloat(r[iNet]) : (grossWeight && karatValue ? fineWeight(grossWeight, karatValue) : null);

        const { error } = await (supabase.from("products") as any).insert({
          business_id: businessId,
          name,
          category_id: category?.id || null,
          price: iPrice >= 0 ? parseFloat(r[iPrice]) || 0 : 0,
          weight: grossWeight,
          weight_value: grossWeight,
          weight_unit: "gram",
          stock_quantity: iStock >= 0 ? parseFloat(r[iStock]) || 0 : 0,
          purity_karat: karatValue,
          gross_weight: grossWeight,
          net_weight: netWeight,
          cost_weight: iCost >= 0 && r[iCost] ? parseFloat(r[iCost]) : null,
          serial_number: iSerial >= 0 ? (r[iSerial] || null) : null,
        });
        if (error) failed++; else success++;
      }

      toast({
        title: "Import complete",
        description: `${success} product(s) imported${failed ? `, ${failed} failed` : ""}.`,
        variant: failed && !success ? "destructive" : undefined,
      });
      refetchProducts();
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const generateSerial = () => `SN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const columns = [
    { key: "image_url", label: "", render: (v: string, row: any) => (
      <Avatar className="w-8 h-8 rounded-md">
        <AvatarImage src={v || undefined} className="object-cover" />
        <AvatarFallback className="rounded-md text-xs bg-primary/10 text-primary">{row.name?.[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
    )},
    { key: "name", label: "Name" },
    { key: "category_id", label: "Category", render: (v: string) => categories.find((c: any) => c.id === v)?.name || "-" },
    { key: "price", label: "Price", render: (v: number) => formatCurrency(v) },
    { key: "stock_quantity", label: "Stock", render: (v: number) => (
      Number(v) <= 0
        ? <span className="inline-flex items-center rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-xs font-semibold">Out of Stock</span>
        : <span className="font-medium">{v}</span>
    )},
    { key: "purity_karat", label: "Purity", render: (v: number) => v ? `${v}K` : "-" },
    { key: "weight_value", label: "Weight", render: (v: number, row: any) => v ? `${Number(v).toFixed(3)} ${row.weight_unit}` : "-" },
    { key: "cost_weight", label: "Cost Wt (g)", render: (v: number) => v ? Number(v).toFixed(4) : "-" },
    { key: "serial_number", label: "Serial #", render: (v: string) => v || "-" },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const grossWeight = form.gross_weight ? parseFloat(form.gross_weight) : null;
    const karatValue = form.purity_karat ? parseInt(form.purity_karat) : null;
    const netWeightCalc = grossWeight && karatValue ? fineWeight(grossWeight, karatValue) : null;

    const record = {
      name: form.name,
      category_id: form.category_id || null,
      price: parseFloat(form.price) || 0,
      weight: grossWeight,
      weight_value: grossWeight,
      weight_unit: form.weight_unit,
      stock_quantity: parseFloat(form.stock_quantity) || 0,
      image_url: form.image_url || null,
      purity_karat: karatValue,
      gross_weight: grossWeight,
      net_weight: netWeightCalc,
      serial_number: form.serial_number || null,
      cost_weight: form.cost_weight ? parseFloat(form.cost_weight) : null,
    };

    const ok = editing ? await update(editing.id, record) : await create(record);
    if (ok) { setOpen(false); setEditing(null); resetForm(); }
  };

  const resetForm = () => setForm({ name: "", category_id: "", price: "", weight_value: "", weight_unit: "gram", stock_quantity: "", image_url: "", purity_karat: "", gross_weight: "", net_weight: "", serial_number: "", cost_weight: "" });

  const openEdit = (row: any) => {
    setEditing(row);
    setForm({
      name: row.name,
      category_id: row.category_id || "",
      price: String(row.price),
      weight_value: row.weight_value ? String(row.weight_value) : "",
      weight_unit: row.weight_unit || "gram",
      stock_quantity: String(row.stock_quantity),
      image_url: row.image_url || "",
      purity_karat: row.purity_karat ? String(row.purity_karat) : "",
      gross_weight: row.gross_weight ? String(row.gross_weight) : "",
      net_weight: row.net_weight ? String(row.net_weight) : "",
      serial_number: row.serial_number || "",
      cost_weight: row.cost_weight ? String(row.cost_weight) : "",
    });
    setOpen(true);
  };

  return (
    <AppLayout>
      <div className="space-y-4 animate-fade-in">
        <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Products</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-44 text-sm"><SelectValue placeholder="Filter by Category" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={stockFilter} onValueChange={setStockFilter}>
              <SelectTrigger className="w-40 text-sm"><SelectValue placeholder="Stock Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stock</SelectItem>
                <SelectItem value="in">In Stock</SelectItem>
                <SelectItem value="sold">Sold Out</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" className="gap-2" onClick={() => window.dispatchEvent(new Event("open-print-dialog"))}>
              <Printer className="w-4 h-4" /> Print
            </Button>
            <Button variant="outline" className="gap-2" onClick={handleExport}>
              <Download className="w-4 h-4" /> Export
            </Button>
            <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleImportFile} />
            <Button variant="outline" className="gap-2" disabled={importing} onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-4 h-4" /> {importing ? "Importing..." : "Import"}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button onClick={() => { setEditing(null); resetForm(); setForm(f => ({ ...f, serial_number: generateSerial() })); setOpen(true); }} className="gap-2"><Plus className="w-4 h-4" /> Add Product</Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>{editing ? "Edit" : "Add"} Product</DialogTitle></DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Image */}
                <div className="flex justify-center pb-2">
                  <ImageUpload currentUrl={form.image_url} onUpload={(url) => setForm({ ...form, image_url: url })} folder="product-images" />
                </div>

                {/* Basic Info */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">BASIC INFO</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Product Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required className="text-sm" />
                    <Select value={form.category_id} onValueChange={v => setForm({ ...form, category_id: v })}>
                      <SelectTrigger className="text-sm"><SelectValue placeholder="Category" /></SelectTrigger>
                      <SelectContent>
                        {categories.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Pricing & Stock */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">PRICING & STOCK</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Price (PKR)" type="number" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} required className="text-sm" />
                    <Input placeholder="Stock Qty" type="number" value={form.stock_quantity} onChange={e => setForm({ ...form, stock_quantity: e.target.value })} required className="text-sm" />
                  </div>
                </div>

                {/* Purity & Weight */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">PURITY & WEIGHT</p>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <Select value={form.purity_karat} onValueChange={v => setForm({ ...form, purity_karat: v })}>
                      <SelectTrigger className="text-sm"><SelectValue placeholder="Purity" /></SelectTrigger>
                      <SelectContent>
                        {KARAT_TABLE.map((k) => <SelectItem key={k.karat} value={String(k.karat)}>{k.karat}K</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Input placeholder="Gross Weight (g)" type="number" step="0.01" value={form.gross_weight} onChange={e => setForm({ ...form, gross_weight: e.target.value })} className="text-sm" />
                  </div>
                  <div className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
                    Net Weight: {form.gross_weight && form.purity_karat ? fineWeight(parseFloat(form.gross_weight), parseInt(form.purity_karat)).toFixed(4) : "—"} g
                  </div>
                </div>

                {/* Cost Weight — internal only, never shown to customer */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">COST (INTERNAL ONLY — NEVER PRINTED)</p>
                  <Input
                    placeholder="Cost Weight (g) — fine gold weight for profit calculation"
                    type="number" step="0.0001"
                    value={form.cost_weight}
                    onChange={e => setForm({ ...form, cost_weight: e.target.value })}
                    className="text-sm"
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Apna Kaat nikaal ke fine weight yahan type karo. Customer ko sirf Gross Weight (upar) dikhega.
                  </p>
                </div>

                {/* Serial & ID */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">IDENTIFICATION</p>
                  <Input placeholder="Serial Number / Barcode" value={form.serial_number} onChange={e => setForm({ ...form, serial_number: e.target.value })} className="text-sm" />
                </div>

                <Button type="submit" className="w-full mt-4">{editing ? "Update" : "Create"} Product</Button>
              </form>
            </DialogContent>
            </Dialog>
          </div>
        </div>
        <UrlQueryChip q={urlQ} onClear={clearUrlQ} count={filteredData.length} />
        <DataTable
          columns={columns}
          data={filteredData}
          onEdit={openEdit}
          onDelete={(row) => remove(row.id)}
          onSell={(row) => navigate("/sales", { state: { sellProductId: row.id } })}
          disableActions={(row) => Number(row.stock_quantity) <= 0}
          rowClassName={(row) => Number(row.stock_quantity) <= 0 ? "bg-blue-800 text-black hover:bg-blue-800" : ""}
          pageSize={20}
        />
      </div>
    </AppLayout>
  );
};

export default Products;
