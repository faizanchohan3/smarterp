import { useState } from "react";
import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import FigureStrip from "@/components/reports/FigureStrip";
import { ReportSection, ReportEmpty } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

// Normal-balance sign convention: Assets & Expenses grow with debit;
// Liabilities, Equity & Revenue grow with credit.
const DEBIT_NORMAL = ["asset", "expense"];

const TYPE_LABELS: Record<string, string> = {
  asset: "Assets", liability: "Liabilities", equity: "Equity", revenue: "Revenue", expense: "Expenses",
};
const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"];

const ReportChartOfAccounts = () => {
  const { data: accounts } = useBusinessData("chart_of_accounts");
  const { data: ledgerEntries } = useBusinessData("ledger_entries");
  const period = usePeriod("all");
  const [selectedAccount, setSelectedAccount] = useState("all");

  const accountLedger = ledgerEntries.filter((e: any) => e.entry_type === "account");
  const filtered = accountLedger.filter((e: any) => period.contains(e.created_at));

  const sortedAccounts = [...accounts].sort((a: any, b: any) => String(a.code).localeCompare(String(b.code)));
  const activeAccount = accounts.find((a: any) => a.id === selectedAccount);

  // Single-account view: full transaction history with a running balance,
  // like Ledger's per-party detail view.
  const accountEntries = selectedAccount === "all" ? [] : filtered.filter((e: any) => e.account_id === selectedAccount);
  const accountRows = (() => {
    if (!activeAccount) return [];
    let balance = 0;
    const debitNormal = DEBIT_NORMAL.includes(activeAccount.type);
    return [...accountEntries].reverse().map((e: any) => {
      balance += debitNormal ? Number(e.debit || 0) - Number(e.credit || 0) : Number(e.credit || 0) - Number(e.debit || 0);
      return { ...e, running_balance: balance };
    }).reverse();
  })();
  const accountTotalDebit = accountEntries.reduce((s: number, e: any) => s + Number(e.debit || 0), 0);
  const accountTotalCredit = accountEntries.reduce((s: number, e: any) => s + Number(e.credit || 0), 0);
  const accountBalance = activeAccount
    ? (DEBIT_NORMAL.includes(activeAccount.type) ? accountTotalDebit - accountTotalCredit : accountTotalCredit - accountTotalDebit)
    : 0;

  const balanceFor = (accountId: string, type: string) => {
    const entries = filtered.filter((e: any) => e.account_id === accountId);
    const debit = entries.reduce((s: number, e: any) => s + Number(e.debit || 0), 0);
    const credit = entries.reduce((s: number, e: any) => s + Number(e.credit || 0), 0);
    return { debit, credit, balance: DEBIT_NORMAL.includes(type) ? debit - credit : credit - debit };
  };

  const rowsByType: Record<string, any[]> = {};
  for (const type of TYPE_ORDER) {
    rowsByType[type] = accounts
      .filter((a: any) => a.type === type)
      .map((a: any) => ({ ...a, ...balanceFor(a.id, type) }))
      .sort((a: any, b: any) => String(a.code).localeCompare(String(b.code)));
  }

  const totalByType = (type: string) => rowsByType[type].reduce((s, r) => s + r.balance, 0);
  const totalAssets = totalByType("asset");
  const totalLiabilities = totalByType("liability");
  const totalEquity = totalByType("equity");
  const totalRevenue = totalByType("revenue");
  const totalExpense = totalByType("expense");
  const netIncome = totalRevenue - totalExpense;

  const totalDebits = filtered.reduce((s: number, e: any) => s + Number(e.debit || 0), 0);
  const totalCredits = filtered.reduce((s: number, e: any) => s + Number(e.credit || 0), 0);

  const fc = formatCurrency;
  const signed = (n: number) => (n < 0 ? `− ${fc(Math.abs(n))}` : fc(n));
  const inBalance = Math.abs(totalDebits - totalCredits) < 1;
  const periodText = period.label === "All time" ? "all time" : period.label;

  const accountPicker = (
    <Select value={selectedAccount} onValueChange={setSelectedAccount}>
      <SelectTrigger className="h-9 w-full bg-card text-sm sm:w-56" aria-label="Account"><SelectValue placeholder="All accounts" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All accounts</SelectItem>
        {sortedAccounts.map((a: any) => (
          <SelectItem key={a.id} value={a.id}>{a.code} {a.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <ReportLayout
      title="Chart of accounts"
      description="Balance of every account for the period, or pick one account to see its full history."
      period={period}
      controls={accountPicker}
      receiptOnly
      printSubtitle={activeAccount ? `${activeAccount.code} ${activeAccount.name}, ${period.label}` : `Trial balance, ${period.label}`}
    >
      {activeAccount ? (
        <>
          <BottomLine
            label={`${activeAccount.code} ${activeAccount.name}, ${periodText}`}
            value={fc(Math.abs(accountBalance))}
            tone={accountBalance < 0 ? "loss" : "neutral"}
            note={accountBalance < 0 ? "Running against this account's normal balance." : `${accountEntries.length} entr${accountEntries.length === 1 ? "y" : "ies"} in this period.`}
            parts={[
              { label: "Debits", value: fc(accountTotalDebit) },
              { label: "Credits", value: fc(accountTotalCredit) },
            ]}
          />
          <ReportSection title="Entries" aside="Newest first, with running balance">
            <DataTable columns={[
              { key: "created_at", label: "Date", render: (v: string) => new Date(v).toLocaleDateString() },
              { key: "description", label: "Description" },
              { key: "debit", label: "Debit", render: (v: number) => Number(v) > 0 ? fc(v) : <span className="text-muted-foreground">—</span> },
              { key: "credit", label: "Credit", render: (v: number) => Number(v) > 0 ? fc(v) : <span className="text-muted-foreground">—</span> },
              { key: "running_balance", label: "Balance", render: (v: number) => (
                <span className={v < 0 ? "font-medium text-destructive" : "font-medium"}>{signed(v)}</span>
              )},
            ]} data={accountRows} />
          </ReportSection>
        </>
      ) : (
        <>
          <BottomLine
            label={`Net income, ${periodText}`}
            value={signed(netIncome)}
            tone={netIncome >= 0 ? "gain" : "loss"}
            note={inBalance
              ? `Debits and credits agree at ${fc(totalDebits)}. The trial balance holds.`
              : <span className="text-destructive">Debits {fc(totalDebits)} and credits {fc(totalCredits)} differ by {fc(Math.abs(totalDebits - totalCredits))}.</span>}
            parts={[
              { label: "Revenue", value: fc(totalRevenue), op: "+" },
              { label: "Expenses", value: fc(totalExpense), op: "−" },
              { label: "Net income", value: signed(netIncome), op: "=" },
            ]}
          />

          <FigureStrip figures={[
            { label: "Assets", value: fc(totalAssets) },
            { label: "Liabilities", value: fc(totalLiabilities) },
            { label: "Equity", value: fc(totalEquity) },
          ]} />

          {accountLedger.length === 0 && (
            <ReportEmpty>
              No account-level entries yet. They appear here once the app posts one automatically, such as a salaries-payable accrual.
            </ReportEmpty>
          )}

          {TYPE_ORDER.map(type => (
            rowsByType[type].length > 0 && (
              <ReportSection key={type} title={TYPE_LABELS[type]} aside={fc(totalByType(type))}>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="w-20 py-2 pr-3 font-medium">Code</th>
                        <th className="py-2 pr-3 font-medium">Account</th>
                        <th className="py-2 pl-3 text-right font-medium">Debit</th>
                        <th className="py-2 pl-3 text-right font-medium">Credit</th>
                        <th className="py-2 pl-3 text-right font-medium">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rowsByType[type].map((a: any) => (
                        <tr key={a.id} className="border-b border-dashed last:border-b-0">
                          <td className="py-2.5 pr-3 tabular-nums text-muted-foreground">{a.code}</td>
                          <td className="py-2.5 pr-3">
                            <button
                              type="button"
                              onClick={() => setSelectedAccount(a.id)}
                              className={`rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${a.parent_id ? "pl-4" : "font-medium"}`}
                            >
                              {a.name}
                            </button>
                          </td>
                          <td className="py-2.5 pl-3 text-right">{a.debit > 0 ? fc(a.debit) : <span className="text-muted-foreground">—</span>}</td>
                          <td className="py-2.5 pl-3 text-right">{a.credit > 0 ? fc(a.credit) : <span className="text-muted-foreground">—</span>}</td>
                          <td className={`py-2.5 pl-3 text-right font-medium ${a.balance < 0 ? "text-destructive" : ""}`}>{signed(a.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-foreground/60 font-semibold">
                        <td colSpan={4} className="py-2.5 pr-3">Total {TYPE_LABELS[type].toLowerCase()}</td>
                        <td className="py-2.5 pl-3 text-right">
                          <span className="border-b-[3px] border-double border-bullion pb-0.5">{signed(totalByType(type))}</span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </ReportSection>
            )
          ))}
        </>
      )}
    </ReportLayout>
  );
};

export default ReportChartOfAccounts;
