import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useBusinessData } from "@/hooks/useBusinessData";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import DataTable from "@/components/shared/DataTable";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import FigureStrip from "@/components/reports/FigureStrip";
import { ReportSection } from "@/components/reports/Statement";

const ReportInventory = () => {
  const navigate = useNavigate();
  const { data: products } = useBusinessData("products");
  const { data: categories } = useBusinessData("categories");
  const { businessId } = useAuth();
  const [salesByProduct, setSalesByProduct] = useState<Record<string, any[]>>({});
  const [invoiceDialogProduct, setInvoiceDialogProduct] = useState<any>(null);

  useEffect(() => {
    if (!businessId) return;
    (async () => {
      const { data } = await (supabase
        .from("sale_items")
        .select("*, sales!inner(id, invoice_number, created_at, business_id)") as any)
        .eq("sales.business_id", businessId);
      const grouped: Record<string, any[]> = {};
      (data || []).forEach((it: any) => {
        if (!it.product_id) return;
        (grouped[it.product_id] ||= []).push(it);
      });
      setSalesByProduct(grouped);
    })();
  }, [businessId]);

  const totalProducts = products.length;
  const totalStockValue = products.reduce((sum: number, p: any) => sum + (Number(p.price) * Number(p.stock_quantity)), 0);
  const totalStock = products.reduce((sum: number, p: any) => sum + Number(p.stock_quantity), 0);
  // Gross/Net/Cost weight on a product is PER UNIT — multiply by stock_quantity for the true inventory total
  const totalGrossWeight = products.reduce((sum: number, p: any) => sum + (Number(p.gross_weight) || 0) * Number(p.stock_quantity || 0), 0);
  const totalNetWeight = products.reduce((sum: number, p: any) => sum + (Number(p.net_weight) || 0) * Number(p.stock_quantity || 0), 0);
  const totalCostWeight = products.reduce((sum: number, p: any) => sum + (Number(p.cost_weight) || 0) * Number(p.stock_quantity || 0), 0);

  const categoryBreakdown = categories.map((c: any) => {
    const prods = products.filter((p: any) => p.category_id === c.id);
    return {
      id: c.id,
      name: c.name,
      count: prods.length,
      stock: prods.reduce((s: number, p: any) => s + Number(p.stock_quantity || 0), 0),
      grossWeight: prods.reduce((s: number, p: any) => s + (Number(p.gross_weight) || 0) * Number(p.stock_quantity || 0), 0),
      netWeight: prods.reduce((s: number, p: any) => s + (Number(p.net_weight) || 0) * Number(p.stock_quantity || 0), 0),
      costWeight: prods.reduce((s: number, p: any) => s + (Number(p.cost_weight) || 0) * Number(p.stock_quantity || 0), 0),
    };
  });
  const uncategorizedCount = products.filter((p: any) => !p.category_id).length;

  const getProductSales = (productId: string) => salesByProduct[productId] || [];
  const totalSold = (productId: string) => getProductSales(productId).reduce((s: number, it: any) => s + Number(it.quantity || 0), 0);
  const totalSaleAmount = (productId: string) => getProductSales(productId).reduce((s: number, it: any) => s + Number(it.total || 0), 0);

  const g = (n: number) => `${n.toFixed(3)} g`;
  const tola = (n: number) => `${(n / 11.664).toFixed(2)} tola`;
  const maxNet = Math.max(0, ...categoryBreakdown.map((c: any) => c.netWeight));

  return (
    <ReportLayout
      title="Inventory"
      description="Every piece in stock, by weight and by value at today's sale price."
      receiptOnly
      printSubtitle={`${totalProducts} products, ${totalStock} pieces, as of ${new Date().toLocaleDateString("en-PK", { day: "numeric", month: "long", year: "numeric" })}`}
    >
      <BottomLine
        label="Stock value at sale price"
        value={formatCurrency(totalStockValue)}
        note={`${totalStock} piece${totalStock === 1 ? "" : "s"} across ${totalProducts} product${totalProducts === 1 ? "" : "s"} in ${categoryBreakdown.length} categor${categoryBreakdown.length === 1 ? "y" : "ies"}.`}
      />

      <FigureStrip figures={[
        { label: "Gross weight", value: g(totalGrossWeight), hint: tola(totalGrossWeight) },
        { label: "Net weight", value: g(totalNetWeight), hint: tola(totalNetWeight) },
        { label: "Cost weight", value: g(totalCostWeight), hint: tola(totalCostWeight) },
        { label: "Pieces in stock", value: String(totalStock), hint: `${totalProducts} products` },
      ]} />

      <ReportSection title="By category" aside={uncategorizedCount > 0 ? `${uncategorizedCount} product${uncategorizedCount === 1 ? "" : "s"} without a category` : undefined}>
        <DataTable columns={[
          { key: "name", label: "Category", render: (v: string) => <span className="font-medium">{v}</span> },
          { key: "count", label: "Products" },
          { key: "stock", label: "Pieces" },
          { key: "grossWeight", label: "Gross (g)", render: (v: number) => v.toFixed(3) },
          { key: "netWeight", label: "Net (g)", render: (v: number) => (
            <span className="flex items-center gap-3">
              <span className="w-20 tabular-nums">{v.toFixed(3)}</span>
              <span className="hidden h-1.5 w-24 rounded-full bg-muted sm:block print:hidden" aria-hidden>
                <span className="block h-full rounded-full bg-bullion" style={{ width: `${maxNet > 0 ? (v / maxNet) * 100 : 0}%` }} />
              </span>
            </span>
          )},
          { key: "costWeight", label: "Cost (g)", render: (v: number) => v > 0 ? v.toFixed(3) : <span className="text-muted-foreground">—</span> },
        ]} data={categoryBreakdown} />
      </ReportSection>

      <ReportSection title="Products" aside="Select a product to see the invoices it was sold on">
        <DataTable columns={[
          { key: "name", label: "Product", render: (v: string, row: any) => (
            <button
              type="button"
              className="rounded text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-bullion print:text-foreground print:no-underline"
              onClick={() => setInvoiceDialogProduct(row)}
            >
              {v}
            </button>
          )},
          { key: "category_id", label: "Category", render: (v: string) => categories.find((c: any) => c.id === v)?.name || "—" },
          { key: "stock_quantity", label: "In stock" },
          { key: "gross_weight", label: "Gross / piece (g)", render: (v: number) => v ? Number(v).toFixed(3) : "—" },
          { key: "net_weight", label: "Net / piece (g)", render: (v: number) => v ? Number(v).toFixed(3) : "—" },
          { key: "cost_weight", label: "Cost / piece (g)", render: (v: number) => v ? Number(v).toFixed(4) : "—" },
          { key: "id", label: "Sold", render: (_: any, row: any) => totalSold(row.id) || "—" },
          { key: "id", label: "Sales", render: (_: any, row: any) => {
            const amt = totalSaleAmount(row.id);
            return amt > 0 ? formatCurrency(amt) : "—";
          }},
        ]} data={products} />
      </ReportSection>

      {/* Invoices for a product — screen only */}
      <Dialog open={!!invoiceDialogProduct} onOpenChange={(o) => !o && setInvoiceDialogProduct(null)}>
        <DialogContent className="max-w-lg print:hidden">
          <DialogHeader><DialogTitle>{invoiceDialogProduct?.name} sold on</DialogTitle></DialogHeader>
          {invoiceDialogProduct && (
            getProductSales(invoiceDialogProduct.id).length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">This product hasn't been sold yet.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full text-sm">
                  <thead><tr className="bg-muted/50">
                    <th className="p-2.5 text-left font-medium">Invoice</th>
                    <th className="p-2.5 text-left font-medium">Date</th>
                    <th className="p-2.5 text-right font-medium">Qty</th>
                    <th className="p-2.5 text-right font-medium">Amount</th>
                  </tr></thead>
                  <tbody>
                    {getProductSales(invoiceDialogProduct.id)
                      .sort((a: any, b: any) => new Date(b.sales.created_at).getTime() - new Date(a.sales.created_at).getTime())
                      .map((it: any) => (
                        <tr key={it.id} className="border-t">
                          <td className="p-2.5">
                            <button
                              type="button"
                              className="rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-bullion"
                              onClick={() => navigate(`/sales/${it.sales.id}`)}
                            >
                              {it.sales.invoice_number}
                            </button>
                          </td>
                          <td className="p-2.5">{new Date(it.sales.created_at).toLocaleDateString()}</td>
                          <td className="p-2.5 text-right">{it.quantity}</td>
                          <td className="p-2.5 text-right">{formatCurrency(it.total)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
    </ReportLayout>
  );
};

export default ReportInventory;
