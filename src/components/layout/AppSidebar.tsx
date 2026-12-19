import { useAuth } from "@/contexts/AuthContext";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, Truck, Package, Tag, ShoppingCart, Receipt,
  Wallet, BookOpen, CreditCard, UserCog, LogOut, Building2,
  BarChart3, TrendingUp, ArrowDownCircle, ArrowUpCircle, ClipboardList,
  ChevronDown, FlaskConical, Coins, Settings, FileSpreadsheet,
  Hammer, Wrench, Gem, ShieldCheck, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import goldLogo from "@/assets/gold-logo.png";
import InstallAppButton from "./InstallAppButton";

interface NavItem { label: string; icon: LucideIcon; path: string }

// Grouped by where the work happens in the shop, so the long list scans fast.
const shopGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Counter",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
      { label: "Sales", icon: ShoppingCart, path: "/sales" },
      { label: "Gold rates", icon: Coins, path: "/gold-rates" },
      { label: "Purity test", icon: FlaskConical, path: "/gold-purity-test" },
    ],
  },
  {
    title: "Stock",
    items: [
      { label: "Products", icon: Package, path: "/products" },
      { label: "Categories", icon: Tag, path: "/categories" },
      { label: "Purchases", icon: Receipt, path: "/purchases" },
    ],
  },
  {
    title: "People",
    items: [
      { label: "Customers", icon: Users, path: "/customers" },
      { label: "Suppliers", icon: Truck, path: "/suppliers" },
      { label: "Employees", icon: UserCog, path: "/employees" },
    ],
  },
  {
    title: "Accounts",
    items: [
      { label: "Ledger", icon: BookOpen, path: "/ledger" },
      { label: "Payments", icon: CreditCard, path: "/payments" },
      { label: "Expenses", icon: Wallet, path: "/expenses" },
      { label: "Chart of accounts", icon: FileSpreadsheet, path: "/chart-of-accounts" },
    ],
  },
];

const serviceMenuItems: NavItem[] = [
  { label: "Karigars", icon: Hammer, path: "/karigars" },
  { label: "Repairs", icon: Wrench, path: "/repairs" },
  { label: "Custom orders", icon: Gem, path: "/custom-orders" },
];

const reportMenuItems: NavItem[] = [
  { label: "All reports", icon: LayoutDashboard, path: "/reports" },
  { label: "Profit & loss", icon: TrendingUp, path: "/reports/profit-loss" },
  { label: "Balance sheet", icon: FileSpreadsheet, path: "/reports/balance-sheet" },
  { label: "Gold profit", icon: Coins, path: "/reports/gold-profit" },
  { label: "Receivables", icon: ArrowDownCircle, path: "/reports/receivables" },
  { label: "Payables", icon: ArrowUpCircle, path: "/reports/payables" },
  { label: "Sales", icon: ShoppingCart, path: "/reports/sales" },
  { label: "Purchases", icon: Receipt, path: "/reports/purchases" },
  { label: "Expenses", icon: Wallet, path: "/reports/expenses" },
  { label: "Inventory", icon: Package, path: "/reports/inventory" },
  { label: "Customers", icon: Users, path: "/reports/customers" },
  { label: "Suppliers", icon: Truck, path: "/reports/suppliers" },
  { label: "Salaries", icon: ClipboardList, path: "/reports/salaries" },
  { label: "Chart of accounts", icon: FileSpreadsheet, path: "/reports/chart-of-accounts" },
];

const ROLE_LABEL: Record<string, string> = { super_admin: "Super admin", business_admin: "Shop owner", staff: "Staff" };

const adminMenuItems: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard, path: "/admin" },
  { label: "Shops", icon: Building2, path: "/admin/shops" },
  { label: "Users", icon: Users, path: "/admin/users" },
  { label: "Audit log", icon: ShieldCheck, path: "/admin/audit-log" },
];

interface AppSidebarProps {
  onNavigate?: () => void;
}

const itemClass = (active: boolean, nested = false) => cn(
  "relative w-full flex items-center gap-3 rounded-md text-left transition-colors",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
  nested ? "px-3 py-1.5 text-[13px]" : "px-3 py-2 text-sm",
  active
    ? "bg-sidebar-accent text-sidebar-foreground font-medium before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-full before:bg-sidebar-primary"
    : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
);

const AppSidebar = ({ onNavigate }: AppSidebarProps) => {
  const { role, signOut, user, shopName, ownerName, shopLogo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = role === "super_admin";
  const isReportsOpen = location.pathname.startsWith("/reports");
  const isServiceOpen = ["/karigars", "/repairs", "/custom-orders"].some(p => location.pathname.startsWith(p));
  const [reportsOpen, setReportsOpen] = useState(isReportsOpen);
  const [serviceOpen, setServiceOpen] = useState(isServiceOpen);

  const go = (path: string) => {
    navigate(path);
    onNavigate?.();
  };

  const Item = ({ item, nested }: { item: NavItem; nested?: boolean }) => {
    const active = location.pathname === item.path;
    return (
      <button onClick={() => go(item.path)} className={itemClass(active, nested)} aria-current={active ? "page" : undefined}>
        <item.icon className={cn("shrink-0", nested ? "w-3.5 h-3.5" : "w-4 h-4", active && "text-sidebar-primary")} />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  const Group = ({ title, icon: Icon, open, onOpenChange, current, items }: {
    title: string; icon: LucideIcon; open: boolean; onOpenChange: (o: boolean) => void; current: boolean; items: NavItem[];
  }) => (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger className={itemClass(current && !open)}>
        <Icon className={cn("w-4 h-4 shrink-0", current && "text-sidebar-primary")} />
        <span className="truncate">{title}</span>
        <ChevronDown className={cn("w-3.5 h-3.5 ml-auto transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </CollapsibleTrigger>
      <CollapsibleContent className="ml-[1.35rem] pl-2 border-l border-sidebar-border space-y-0.5 mt-0.5">
        {items.map(item => <Item key={item.path} item={item} nested />)}
      </CollapsibleContent>
    </Collapsible>
  );

  const title = isAdmin ? "SmartERP" : (shopName || "Gold ERP");
  const subtitle = isAdmin ? "Super admin" : (ownerName || "Jewellery shop");

  return (
    <aside className="w-64 h-full bg-gradient-sidebar text-sidebar-foreground flex flex-col border-r border-sidebar-border print:hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="px-4 pt-5 pb-4">
        <div className="flex items-center gap-3">
          {shopLogo && !isAdmin ? (
            <Avatar className="w-10 h-10 rounded-md ring-1 ring-sidebar-primary/50">
              <AvatarImage src={shopLogo} className="object-cover" />
              <AvatarFallback className="rounded-md bg-sidebar-primary text-sidebar-primary-foreground font-semibold">
                {(ownerName || "S")[0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
          ) : (
            <div className="w-10 h-10 rounded-md bg-sidebar-accent ring-1 ring-sidebar-primary/40 flex items-center justify-center">
              <img src={goldLogo} alt="" className="w-7 h-7 object-contain" width={512} height={512} />
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display text-xl leading-none font-bold truncate">{title}</p>
            <p className="text-xs text-sidebar-muted truncate mt-1">{subtitle}</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 pb-3 overflow-y-auto" aria-label="Main">
        {isAdmin ? (
          <div className="space-y-0.5">
            {adminMenuItems.map(item => <Item key={item.path} item={item} />)}
          </div>
        ) : (
          <>
            {shopGroups.map(group => (
              <div key={group.title} className="mt-3 first:mt-0">
                <p className="px-3 pb-1 text-xs text-sidebar-muted/70">{group.title}</p>
                <div className="space-y-0.5">
                  {group.items.map(item => <Item key={item.path} item={item} />)}
                </div>
              </div>
            ))}
            <div className="mt-3 space-y-0.5">
              <p className="px-3 pb-1 text-xs text-sidebar-muted/70">Workshop & reports</p>
              <Group title="Repairs & orders" icon={Wrench} open={serviceOpen} onOpenChange={setServiceOpen} current={isServiceOpen} items={serviceMenuItems} />
              <Group title="Reports" icon={BarChart3} open={reportsOpen} onOpenChange={setReportsOpen} current={isReportsOpen} items={reportMenuItems} />
              {role === "business_admin" && <Item item={{ label: "Audit log", icon: ShieldCheck, path: "/audit-log" }} />}
            </div>
          </>
        )}
      </nav>

      <div className="p-3 border-t border-sidebar-border space-y-0.5">
        <div className="px-3 pb-1.5 flex items-center gap-2 min-w-0">
          <p className="text-xs text-sidebar-muted truncate" title={user?.email || ""}>{user?.email}</p>
          {role && (
            <span className="shrink-0 rounded-full border border-sidebar-primary/40 px-1.5 py-px text-[10px] font-medium text-sidebar-primary">
              {ROLE_LABEL[role] || role}
            </span>
          )}
        </div>
        <InstallAppButton className={cn(itemClass(false), "text-sidebar-primary hover:text-sidebar-primary")} />
        {!isAdmin && <Item item={{ label: "Settings", icon: Settings, path: "/settings" }} />}
        <button onClick={signOut} className={cn(itemClass(false), "hover:text-rose-200")}>
          <LogOut className="w-4 h-4 shrink-0" />
          Sign out
        </button>
      </div>
    </aside>
  );
};

export default AppSidebar;
