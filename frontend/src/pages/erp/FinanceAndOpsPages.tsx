import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Download,
  Eye,
  LayoutGrid,
  List,
  MessageSquare,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

function downloadCsv(filename: string, headers: string[], rows: any[][]) {
  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function FinancePage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"ledger" | "invoices" | "expenses" | "parties">("ledger");
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  // Transaction form
  const [txType, setTxType] = useState<"income" | "expense">("income");
  const [txCat, setTxCat] = useState("");
  const [txAmt, setTxAmt] = useState("");
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txDesc, setTxDesc] = useState("");

  // Expense form
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Operations");
  const [amount, setAmount] = useState("");
  const [expDeptId, setExpDeptId] = useState("");

  // Budget form
  const [budDeptId, setBudDeptId] = useState("");
  const [budCat, setBudCat] = useState("");
  const [budPeriod, setBudPeriod] = useState("2026-Q4");
  const [budAmt, setBudAmt] = useState("");

  // Invoice form
  const [invType, setInvType] = useState<"receivable" | "payable">("receivable");
  const [invPartyId, setInvPartyId] = useState("");
  const [invDue, setInvDue] = useState("");
  const [invSub, setInvSub] = useState("");
  const [invTax, setInvTax] = useState("0");

  // Customer & Vendor forms
  const [custName, setCustName] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [vendName, setVendName] = useState("");
  const [vendCat, setVendCat] = useState("General");
  const [vendEmail, setVendEmail] = useState("");

  const { data: report, refetch: refetchSummary } = useQuery({ queryKey: ["fin-summary"], queryFn: () => apiRequest("/finance/reports/summary") });
  const { data: txs = [], refetch: refetchTxs } = useQuery({ queryKey: ["fin-txs"], queryFn: () => apiRequest("/finance/transactions") });
  const { data: invoices = [], refetch: refetchInvs } = useQuery({ queryKey: ["fin-invs"], queryFn: () => apiRequest("/finance/invoices") });
  const { data: expenses = [], refetch: refetchExps } = useQuery({ queryKey: ["fin-exps"], queryFn: () => apiRequest("/finance/expenses") });
  const { data: budgets = [], refetch: refetchBudgets } = useQuery({ queryKey: ["fin-budgets"], queryFn: () => apiRequest("/finance/budgets") });
  const { data: customers = [], refetch: refetchCusts } = useQuery({ queryKey: ["fin-customers"], queryFn: () => apiRequest("/finance/customers") });
  const { data: vendors = [], refetch: refetchVends } = useQuery({ queryKey: ["fin-vendors"], queryFn: () => apiRequest("/finance/vendors") });
  const { data: depts = [] } = useQuery({ queryKey: ["hrm-depts"], queryFn: () => apiRequest("/hrm/departments") });

  const clearAlerts = () => {
    setBanner("");
    setErr("");
  };

  const recordTx = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      await apiRequest("/finance/transactions", {
        method: "POST",
        body: JSON.stringify({
          tx_type: txType,
          category: txCat || (txType === "income" ? "Revenue" : "Operating"),
          amount: Number(txAmt),
          transaction_date: txDate,
          description: txDesc,
        }),
      });
      setTxAmt("");
      setTxDesc("");
      setTxCat("");
      setBanner(`Recorded ${txType} transaction.`);
      refetchTxs();
      refetchSummary();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      const res = await apiRequest("/finance/expenses", {
        method: "POST",
        body: JSON.stringify({
          title,
          category,
          amount: Number(amount),
          department_id: expDeptId ? Number(expDeptId) : null,
        }),
      });
      setTitle("");
      setAmount("");
      setBanner(res.is_anomaly ? "Expense recorded and flagged as statistical anomaly for Finance review." : "Expense submitted for approval.");
      refetchExps();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const decideExpense = async (id: number, decision: string) => {
    clearAlerts();
    try {
      await apiRequest(`/finance/expenses/${id}/decision?decision=${decision}`, { method: "POST" });
      setBanner(`Expense ${decision}.`);
      refetchExps();
      refetchSummary();
      refetchTxs();
      refetchBudgets();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const createBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      await apiRequest("/finance/budgets", {
        method: "POST",
        body: JSON.stringify({
          department_id: budDeptId ? Number(budDeptId) : null,
          category: budCat,
          fiscal_period: budPeriod,
          allocated_amount: Number(budAmt),
        }),
      });
      setBudCat("");
      setBudAmt("");
      setBanner("Budget allocated.");
      refetchBudgets();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      await apiRequest("/finance/invoices", {
        method: "POST",
        body: JSON.stringify({
          invoice_type: invType,
          customer_id: invType === "receivable" && invPartyId ? Number(invPartyId) : null,
          vendor_id: invType === "payable" && invPartyId ? Number(invPartyId) : null,
          due_date: invDue,
          subtotal: Number(invSub),
          tax_amount: Number(invTax || 0),
        }),
      });
      setInvSub("");
      setInvTax("0");
      setBanner("Invoice created.");
      refetchInvs();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const payInvoice = async (id: number) => {
    clearAlerts();
    try {
      await apiRequest(`/finance/invoices/${id}/pay`, { method: "POST" });
      setBanner("Invoice settled and posted to ledger.");
      refetchInvs();
      refetchSummary();
      refetchTxs();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const addCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      await apiRequest("/finance/customers", {
        method: "POST",
        body: JSON.stringify({ name: custName, email: custEmail || null }),
      });
      setCustName("");
      setCustEmail("");
      setBanner("Customer added.");
      refetchCusts();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const addVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      await apiRequest("/finance/vendors", {
        method: "POST",
        body: JSON.stringify({ name: vendName, category: vendCat, email: vendEmail || null }),
      });
      setVendName("");
      setVendEmail("");
      setBanner("Vendor added.");
      refetchVends();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance & Accounting"
        subtitle="P&L, Cash Flow Ledger, Invoices (AR/AP), Budgets, Expenses, and Counterparties"
        actions={
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["ledger", "Ledger & Income"],
                ["invoices", "Invoices"],
                ["expenses", "Expenses & Budgets"],
                ["parties", "Customers & Vendors"],
              ] as const
            ).map(([k, label]) => (
              <Button key={k} size="sm" variant={tab === k ? "primary" : "outline"} onClick={() => setTab(k)}>
                {label}
              </Button>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                downloadCsv(
                  "nexora-transactions.csv",
                  ["Date", "Type", "Category", "Amount", "Description"],
                  txs.map((t: any) => [t.transaction_date, t.tx_type, t.category, t.amount, t.description])
                )
              }
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {report && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Card><p className="text-xs text-[#64748B]">Total Revenue</p><p className="mt-1 text-xl font-bold text-[#16A34A]">${report.profit_and_loss.total_revenue.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Operating Expenses</p><p className="mt-1 text-xl font-bold text-[#DC2626]">${report.profit_and_loss.total_operating_expenses.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Net Profit</p><p className="mt-1 text-xl font-bold">${report.profit_and_loss.net_profit.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#918574]">Net Margin</p><p className="mt-1 text-xl font-bold text-[#524639] dark:text-[#e0d9d3]">{report.profit_and_loss.margin_percent}%</p></Card>
        </div>
      )}

      {tab === "ledger" && (
        <div className="space-y-6">
          {hasPermission("finance:write") && (
            <Card>
              <h3 className="mb-3 text-sm font-bold">Record Income / Expense Ledger Entry</h3>
              <form onSubmit={recordTx} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                <Select value={txType} onChange={(e) => setTxType(e.target.value as "income" | "expense")}>
                  <option value="income">Income (+)</option>
                  <option value="expense">Expense (-)</option>
                </Select>
                <Input required placeholder="Category (e.g. Sales, SaaS)" value={txCat} onChange={(e) => setTxCat(e.target.value)} />
                <Input required type="number" step="0.01" min="0.01" placeholder="Amount ($)" value={txAmt} onChange={(e) => setTxAmt(e.target.value)} />
                <Input required type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
                <Input placeholder="Description" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} />
                <Button type="submit"><Plus className="h-4 w-4" /> Record Entry</Button>
              </form>
            </Card>
          )}
          <Card>
            <h3 className="mb-3 text-sm font-bold">General Ledger Transactions ({txs.length})</h3>
            {txs.length === 0 ? (
              <EmptyState title="No ledger transactions yet" description="Record income or expenses above, or settle invoices to populate your ledger." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                    <tr><th className="py-2">Date</th><th className="py-2">Type</th><th className="py-2">Category</th><th className="py-2">Description</th><th className="py-2 text-right">Amount</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {txs.map((t: any) => (
                      <tr key={t.id}>
                        <td className="py-2.5">{t.transaction_date}</td>
                        <td className="py-2.5"><Badge tone={t.tx_type === "income" ? "success" : "warning"}>{t.tx_type}</Badge></td>
                        <td className="py-2.5 font-medium">{t.category}</td>
                        <td className="py-2.5 text-[#64748B]">{t.description}</td>
                        <td className={`py-2.5 text-right font-bold ${t.tx_type === "income" ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                          {t.tx_type === "income" ? "+" : "-"}${t.amount.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "invoices" && (
        <div className="space-y-6">
          {hasPermission("finance:write") && (
            <Card>
              <h3 className="mb-3 text-sm font-bold">Create Invoice (AR / AP)</h3>
              <form onSubmit={createInvoice} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                <Select value={invType} onChange={(e) => { setInvType(e.target.value as any); setInvPartyId(""); }}>
                  <option value="receivable">Receivable (Customer)</option>
                  <option value="payable">Payable (Vendor)</option>
                </Select>
                <Select value={invPartyId} onChange={(e) => setInvPartyId(e.target.value)}>
                  <option value="">{invType === "receivable" ? "Select Customer..." : "Select Vendor..."}</option>
                  {(invType === "receivable" ? customers : vendors).map((p: any) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
                <Input required type="date" value={invDue} onChange={(e) => setInvDue(e.target.value)} />
                <Input required type="number" step="0.01" min="0.01" placeholder="Subtotal ($)" value={invSub} onChange={(e) => setInvSub(e.target.value)} />
                <Input type="number" step="0.01" min="0" placeholder="Tax ($)" value={invTax} onChange={(e) => setInvTax(e.target.value)} />
                <Button type="submit"><Plus className="h-4 w-4" /> Create Invoice</Button>
              </form>
            </Card>
          )}
          <Card>
            <h3 className="mb-3 text-sm font-bold">Invoices ({invoices.length})</h3>
            {invoices.length === 0 ? (
              <EmptyState title="No invoices created yet" description="Create a receivable or payable invoice above." />
            ) : (
              <div className="space-y-2.5 text-xs">
                {invoices.map((inv: any) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div>
                      <p className="font-semibold">{inv.invoice_number} — {inv.counterparty || "General Counterparty"}</p>
                      <p className="text-[11px] text-[#64748B] capitalize">{inv.invoice_type} • Due {inv.due_date}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">${inv.total_amount.toLocaleString()}</span>
                      <Badge tone={inv.status === "paid" ? "success" : inv.status === "overdue" ? "danger" : "warning"}>{inv.status}</Badge>
                      {inv.status !== "paid" && hasPermission("finance:approve") && (
                        <Button size="sm" variant="outline" onClick={() => payInvoice(inv.id)}>Settle</Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "expenses" && (
        <div className="space-y-6">
          {hasPermission("finance:write") && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <h3 className="mb-3 text-sm font-bold">Submit Expense Claim</h3>
                <form onSubmit={submitExpense} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input required placeholder="Expense title" value={title} onChange={(e) => setTitle(e.target.value)} />
                  <Input required placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
                  <Input required type="number" step="0.01" min="0.01" placeholder="Amount ($)" value={amount} onChange={(e) => setAmount(e.target.value)} />
                  <Select value={expDeptId} onChange={(e) => setExpDeptId(e.target.value)}>
                    <option value="">Department (optional)...</option>
                    {depts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                  <Button type="submit" className="sm:col-span-2"><Plus className="h-4 w-4" /> Submit Expense</Button>
                </form>
              </Card>
              <Card>
                <h3 className="mb-3 text-sm font-bold">Allocate Department Budget</h3>
                <form onSubmit={createBudget} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select value={budDeptId} onChange={(e) => setBudDeptId(e.target.value)}>
                    <option value="">Company-Wide / Select Dept...</option>
                    {depts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                  <Input required placeholder="Budget category" value={budCat} onChange={(e) => setBudCat(e.target.value)} />
                  <Input required placeholder="Fiscal period (e.g. 2026-Q4)" value={budPeriod} onChange={(e) => setBudPeriod(e.target.value)} />
                  <Input required type="number" step="0.01" min="1" placeholder="Allocated ($)" value={budAmt} onChange={(e) => setBudAmt(e.target.value)} />
                  <Button type="submit" className="sm:col-span-2"><Plus className="h-4 w-4" /> Create Budget</Button>
                </form>
              </Card>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <h3 className="mb-3 text-sm font-bold">Expense Claims ({expenses.length})</h3>
              {expenses.length === 0 ? (
                <EmptyState title="No expenses recorded" description="Submit an expense claim above to track and approve spending." />
              ) : (
                <div className="space-y-2.5 text-xs">
                  {expenses.map((e: any) => (
                    <div key={e.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <div>
                        <p className="font-semibold">{e.title} {e.is_anomaly && <Badge tone="danger">Anomaly</Badge>}</p>
                        <p className="text-[11px] text-[#64748B]">{e.department_name} • {e.category} • {e.expense_date}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold">${e.amount.toLocaleString()}</span>
                        <Badge tone={e.status === "approved" ? "success" : e.status === "pending" ? "warning" : "danger"}>{e.status}</Badge>
                        {e.status === "pending" && hasPermission("finance:approve") && (
                          <>
                            <Button size="sm" variant="success" onClick={() => decideExpense(e.id, "approved")} title="Approve"><Check className="h-3 w-3" /></Button>
                            <Button size="sm" variant="danger" onClick={() => decideExpense(e.id, "rejected")} title="Reject"><X className="h-3 w-3" /></Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h3 className="mb-3 text-sm font-bold">Department Budgets ({budgets.length})</h3>
              {budgets.length === 0 ? (
                <EmptyState title="No budgets configured" description="Allocate a budget to monitor departmental spend limits." />
              ) : (
                <div className="space-y-2 text-xs">
                  {budgets.map((b: any) => (
                    <div key={b.id} className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <div className="flex justify-between">
                        <span className="font-medium">{b.department_name} — {b.category} ({b.fiscal_period})</span>
                        <span>${b.spent_amount.toLocaleString()} / ${b.allocated_amount.toLocaleString()} ({b.utilization_percent}%)</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#9f958a]/30">
                        <div className={`h-1.5 rounded-full ${b.utilization_percent >= b.alert_threshold_percent ? "bg-[#9E3B33]" : "bg-[#524639]"}`} style={{ width: `${Math.min(100, b.utilization_percent)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "parties" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="space-y-4">
            <h3 className="text-sm font-bold">Customers ({customers.length})</h3>
            {hasPermission("finance:write") && (
              <form onSubmit={addCustomer} className="flex flex-wrap gap-2">
                <Input required className="flex-1" placeholder="Customer name" value={custName} onChange={(e) => setCustName(e.target.value)} />
                <Input type="email" className="w-44" placeholder="Billing email" value={custEmail} onChange={(e) => setCustEmail(e.target.value)} />
                <Button size="sm" type="submit"><Plus className="h-4 w-4" /> Add</Button>
              </form>
            )}
            {customers.length === 0 ? (
              <EmptyState title="No customers yet" description="Add customers for accounts receivable invoicing." />
            ) : (
              <div className="space-y-2 text-xs">
                {customers.map((c: any) => (
                  <div key={c.id} className="flex justify-between rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="font-semibold">{c.name}</span>
                    <span className="text-[#64748B]">{c.email || "—"}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h3 className="text-sm font-bold">Vendors & Suppliers ({vendors.length})</h3>
            {hasPermission("finance:write") && (
              <form onSubmit={addVendor} className="flex flex-wrap gap-2">
                <Input required className="flex-1" placeholder="Vendor name" value={vendName} onChange={(e) => setVendName(e.target.value)} />
                <Input className="w-28" placeholder="Category" value={vendCat} onChange={(e) => setVendCat(e.target.value)} />
                <Input type="email" className="w-40" placeholder="Email" value={vendEmail} onChange={(e) => setVendEmail(e.target.value)} />
                <Button size="sm" type="submit"><Plus className="h-4 w-4" /> Add</Button>
              </form>
            )}
            {vendors.length === 0 ? (
              <EmptyState title="No vendors yet" description="Add suppliers for procurement orders and accounts payable." />
            ) : (
              <div className="space-y-2 text-xs">
                {vendors.map((v: any) => (
                  <div key={v.id} className="flex justify-between rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <div>
                      <p className="font-semibold">{v.name}</p>
                      <p className="text-[11px] text-[#64748B]">{v.category} • {v.email || "No email"}</p>
                    </div>
                    <Badge tone="success">{v.performance_score}/5.0</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

export function InventoryPage() {
  const { hasPermission } = useAuth();
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("General");
  const [cost, setCost] = useState("");
  const [stock, setStock] = useState("10");
  const [minStock, setMinStock] = useState("5");
  const [whId, setWhId] = useState("");
  const [vendId, setVendId] = useState("");

  // Warehouse form
  const [whName, setWhName] = useState("");
  const [whCode, setWhCode] = useState("");
  const [whLoc, setWhLoc] = useState("");

  // Custom movement form
  const [mvProdId, setMvProdId] = useState("");
  const [mvType, setMvType] = useState<"in" | "out" | "adjustment">("in");
  const [mvQty, setMvQty] = useState("10");
  const [mvRef, setMvRef] = useState("");

  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: products = [], refetch } = useQuery({ queryKey: ["inv-prods"], queryFn: () => apiRequest("/inventory/products") });
  const { data: val, refetch: refetchVal } = useQuery({ queryKey: ["inv-val"], queryFn: () => apiRequest("/inventory/valuation") });
  const { data: warehouses = [], refetch: refetchWh } = useQuery({ queryKey: ["inv-whs"], queryFn: () => apiRequest("/inventory/warehouses") });
  const { data: movements = [], refetch: refetchMv } = useQuery({ queryKey: ["inv-mvs"], queryFn: () => apiRequest("/inventory/movements") });
  const { data: vendors = [] } = useQuery({ queryKey: ["fin-vendors"], queryFn: () => apiRequest("/finance/vendors") });

  const createWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/inventory/warehouses", {
        method: "POST",
        body: JSON.stringify({ name: whName, code: whCode, location: whLoc }),
      });
      setWhName("");
      setWhCode("");
      setWhLoc("");
      setBanner("Warehouse created.");
      refetchWh();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const addProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/inventory/products", {
        method: "POST",
        body: JSON.stringify({
          sku,
          name,
          category,
          unit_cost: Number(cost),
          current_stock: Number(stock || 0),
          min_stock_level: Number(minStock || 5),
          warehouse_id: whId ? Number(whId) : null,
          preferred_vendor_id: vendId ? Number(vendId) : null,
        }),
      });
      setSku("");
      setName("");
      setCost("");
      setBanner("Product SKU registered.");
      refetch();
      refetchVal();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const adjust = async (productId: number, movementType: "in" | "out" | "adjustment", qty = 5, ref = "MANUAL-ADJ") => {
    setErr("");
    try {
      await apiRequest("/inventory/movements", {
        method: "POST",
        body: JSON.stringify({ product_id: productId, movement_type: movementType, quantity: qty, reference: ref }),
      });
      setBanner(`Stock movement (${movementType} ${qty}) recorded.`);
      refetch();
      refetchVal();
      refetchMv();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mvProdId) return;
    await adjust(Number(mvProdId), mvType, Number(mvQty), mvRef || "MANUAL-ENTRY");
    setMvRef("");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Inventory & Warehouse Management" subtitle="Warehouses, SKU stock levels, valuation, reorder thresholds, and stock movements" />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {val && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Card><p className="text-xs text-[#64748B]">Total SKUs</p><p className="mt-1 text-xl font-bold">{val.total_skus}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Units in Stock</p><p className="mt-1 text-xl font-bold">{val.total_units}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Inventory Valuation</p><p className="mt-1 text-xl font-bold text-[#16A34A]">${val.total_valuation.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Low Stock Alerts</p><p className="mt-1 text-xl font-bold text-[#DC2626]">{val.low_stock_count}</p></Card>
        </div>
      )}

      {hasPermission("inventory:write") && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <h3 className="mb-3 text-sm font-bold">Register Product SKU</h3>
            <form onSubmit={addProduct} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Input required placeholder="SKU (e.g. SKU-101)" value={sku} onChange={(e) => setSku(e.target.value)} />
              <Input required className="sm:col-span-2" placeholder="Product name" value={name} onChange={(e) => setName(e.target.value)} />
              <Input required placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
              <Input required type="number" step="0.01" min="0" placeholder="Unit cost ($)" value={cost} onChange={(e) => setCost(e.target.value)} />
              <Input type="number" min="0" placeholder="Initial stock" value={stock} onChange={(e) => setStock(e.target.value)} />
              <Input type="number" min="0" placeholder="Min stock alert" value={minStock} onChange={(e) => setMinStock(e.target.value)} />
              <Select value={whId} onChange={(e) => setWhId(e.target.value)}>
                <option value="">Warehouse...</option>
                {warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
              <Select value={vendId} onChange={(e) => setVendId(e.target.value)}>
                <option value="">Preferred Vendor...</option>
                {vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <Button type="submit" className="sm:col-span-3"><Plus className="h-4 w-4" /> Add SKU</Button>
            </form>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-bold">Add Warehouse ({warehouses.length})</h3>
            <form onSubmit={createWarehouse} className="space-y-2.5">
              <Input required placeholder="Warehouse name" value={whName} onChange={(e) => setWhName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Input required placeholder="Code (WH-01)" value={whCode} onChange={(e) => setWhCode(e.target.value)} />
                <Input placeholder="City / Location" value={whLoc} onChange={(e) => setWhLoc(e.target.value)} />
              </div>
              <Button type="submit" size="sm" className="w-full"><Plus className="h-4 w-4" /> Create Warehouse</Button>
            </form>
          </Card>
        </div>
      )}

      <Card>
        <h3 className="mb-3 text-sm font-bold">Product Catalog ({products.length})</h3>
        {products.length === 0 ? (
          <EmptyState title="No products in inventory" description="Register a product SKU above to start tracking stock and valuation." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                <tr><th className="py-2">SKU</th><th className="py-2">Product</th><th className="py-2">Warehouse</th><th className="py-2">Stock / Min</th><th className="py-2">Valuation</th><th className="py-2">Quick Adjust</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {products.map((p: any) => (
                  <tr key={p.id}>
                    <td className="py-2.5 font-mono text-[11px]">{p.sku}</td>
                    <td className="py-2.5 font-semibold">{p.name} <span className="text-[11px] font-normal text-[#64748B]">({p.category})</span></td>
                    <td className="py-2.5">{p.warehouse_name}</td>
                    <td className="py-2.5">
                      <Badge tone={p.is_low_stock ? "danger" : "success"}>{p.current_stock} / {p.min_stock_level} {p.unit}</Badge>
                    </td>
                    <td className="py-2.5">${p.valuation.toLocaleString()}</td>
                    <td className="py-2.5 flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => adjust(p.id, "in", 5)}>+5 In</Button>
                      <Button size="sm" variant="outline" onClick={() => adjust(p.id, "out", 5)}>-5 Out</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {products.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {hasPermission("inventory:write") && (
            <Card>
              <h3 className="mb-3 text-sm font-bold">Record Custom Stock Movement</h3>
              <form onSubmit={submitMovement} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select required value={mvProdId} onChange={(e) => setMvProdId(e.target.value)}>
                  <option value="">Select Product...</option>
                  {products.map((p: any) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
                </Select>
                <Select value={mvType} onChange={(e) => setMvType(e.target.value as any)}>
                  <option value="in">Stock In (+)</option>
                  <option value="out">Stock Out (-)</option>
                  <option value="adjustment">Set Exact Stock</option>
                </Select>
                <Input required type="number" min="1" placeholder="Quantity" value={mvQty} onChange={(e) => setMvQty(e.target.value)} />
                <Input placeholder="Reference (e.g. ORDER-42)" value={mvRef} onChange={(e) => setMvRef(e.target.value)} />
                <Button type="submit" className="sm:col-span-2">Post Stock Movement</Button>
              </form>
            </Card>
          )}
          <Card>
            <h3 className="mb-3 text-sm font-bold">Recent Stock Movements ({movements.length})</h3>
            {movements.length === 0 ? (
              <p className="text-xs text-[#9f958a]">No stock movements recorded yet.</p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                {movements.slice(0, 15).map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2 dark:border-slate-800">
                    <div>
                      <p className="font-semibold">{m.product_name}</p>
                      <p className="text-[11px] text-[#64748B]">Ref: {m.reference || "Manual"}</p>
                    </div>
                    <Badge tone={m.movement_type === "in" ? "success" : "warning"}>
                      {m.movement_type.toUpperCase()} {m.quantity}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

export function ProcurementPage() {
  const { hasPermission } = useAuth();
  const [vendorId, setVendorId] = useState("");
  const [prodId, setProdId] = useState("");
  const [qty, setQty] = useState("25");
  const [unitCost, setUnitCost] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");

  const [vName, setVName] = useState("");
  const [vCat, setVCat] = useState("General");
  const [vEmail, setVEmail] = useState("");

  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: orders = [], refetch } = useQuery({ queryKey: ["proc-orders"], queryFn: () => apiRequest("/procurement/orders") });
  const { data: vendors = [], refetch: refetchVends } = useQuery({ queryKey: ["fin-vendors"], queryFn: () => apiRequest("/finance/vendors") });
  const { data: products = [] } = useQuery({ queryKey: ["inv-prods"], queryFn: () => apiRequest("/inventory/products") });

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBanner("");
    try {
      const prod = products.find((p: any) => p.id === Number(prodId));
      const item = prod
        ? { product_id: prod.id, name: prod.name, quantity: Number(qty), unit_cost: Number(unitCost || prod.unit_cost) }
        : { name: notes || "Supply Order", quantity: Number(qty), unit_cost: Number(unitCost || 10) };
      await apiRequest("/procurement/orders", {
        method: "POST",
        body: JSON.stringify({
          vendor_id: Number(vendorId),
          items: [item],
          expected_delivery_date: deliveryDate || null,
          notes: notes || null,
        }),
      });
      setNotes("");
      setBanner("Purchase order submitted for approval.");
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const addVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/finance/vendors", {
        method: "POST",
        body: JSON.stringify({ name: vName, category: vCat, email: vEmail || null }),
      });
      setVName("");
      setVEmail("");
      setBanner("Supplier added.");
      refetchVends();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const approve = async (id: number, decision = "approved") => {
    setErr("");
    try {
      await apiRequest(`/procurement/orders/${id}/approve?decision=${decision}`, { method: "POST" });
      setBanner(`Purchase order ${decision}.`);
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const deliver = async (id: number) => {
    setErr("");
    try {
      await apiRequest(`/procurement/orders/${id}/deliver`, { method: "POST" });
      setBanner("PO marked delivered — inventory stock & AP invoice updated.");
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Procurement & Vendor Management" subtitle="Purchase approvals, supplier orders, delivery receipts, and vendor performance" />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {hasPermission("procurement:write") && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <h3 className="mb-3 text-sm font-bold">Create Purchase Order</h3>
            <form onSubmit={createPo} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select required value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                <option value="">Select Supplier...</option>
                {vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <Select
                value={prodId}
                onChange={(e) => {
                  setProdId(e.target.value);
                  const found = products.find((p: any) => p.id === Number(e.target.value));
                  if (found) setUnitCost(String(found.unit_cost));
                }}
              >
                <option value="">Product SKU (optional)...</option>
                {products.map((p: any) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
              </Select>
              <Input required type="number" min="1" placeholder="Quantity" value={qty} onChange={(e) => setQty(e.target.value)} />
              <Input required type="number" step="0.01" min="0.01" placeholder="Unit Cost ($)" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
              <Input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
              <Input placeholder="Item / Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <Button type="submit" className="sm:col-span-3"><Plus className="h-4 w-4" /> Submit Purchase Order</Button>
            </form>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-bold">Add Supplier</h3>
            <form onSubmit={addVendor} className="space-y-2.5">
              <Input required placeholder="Supplier name" value={vName} onChange={(e) => setVName(e.target.value)} />
              <Input placeholder="Category" value={vCat} onChange={(e) => setVCat(e.target.value)} />
              <Input type="email" placeholder="Order email" value={vEmail} onChange={(e) => setVEmail(e.target.value)} />
              <Button type="submit" size="sm" className="w-full"><Plus className="h-4 w-4" /> Add Supplier</Button>
            </form>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold">Purchase Orders ({orders.length})</h3>
          {orders.length === 0 ? (
            <EmptyState title="No purchase orders yet" description="Add a supplier and create a purchase order above." />
          ) : (
            <div className="space-y-2.5 text-xs">
              {orders.map((po: any) => (
                <div key={po.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <p className="font-semibold">{po.po_number} — {po.vendor_name}</p>
                    <p className="text-[11px] text-[#64748B]">{po.notes || "Standard restock"} • Total: ${po.total_amount.toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={po.status === "delivered" ? "success" : po.status === "ordered" ? "primary" : po.status === "rejected" ? "danger" : "warning"}>{po.status}</Badge>
                    {po.status === "pending_approval" && hasPermission("procurement:approve") && (
                      <>
                        <Button size="sm" variant="success" onClick={() => approve(po.id, "approved")}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => approve(po.id, "rejected")}>Reject</Button>
                      </>
                    )}
                    {po.status === "ordered" && hasPermission("procurement:write") && (
                      <Button size="sm" variant="outline" onClick={() => deliver(po.id)}>Mark Delivered</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <h3 className="mb-3 text-sm font-bold">Approved Suppliers ({vendors.length})</h3>
          {vendors.length === 0 ? (
            <EmptyState title="No suppliers registered" description="Add suppliers to start issuing purchase orders." />
          ) : (
            <div className="space-y-2.5 text-xs">
              {vendors.map((v: any) => (
                <div key={v.id} className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                  <div className="flex justify-between font-semibold">
                    <span>{v.name}</span>
                    <Badge tone="success">{v.performance_score}/5.0</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-[#64748B]">{v.category} • On-time: {v.on_time_delivery_rate}% • Net {v.payment_terms_days}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function ProjectsPage() {
  const { hasPermission } = useAuth();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pDeadline, setPDeadline] = useState("");
  const [pBudget, setPBudget] = useState("10000");
  const [pDeptId, setPDeptId] = useState("");

  const [tTitle, setTTitle] = useState("");
  const [tDue, setTDue] = useState("");
  const [tPriority, setTPriority] = useState("medium");
  const [tAssignee, setTAssignee] = useState("");
  const [tHours, setTHours] = useState("8");

  const [commentTaskId, setCommentTaskId] = useState<number | null>(null);
  const [commentText, setCommentText] = useState("");
  const [banner, setBanner] = useState("");

  const { data: projects = [], refetch: refetchProjs } = useQuery({ queryKey: ["projects"], queryFn: () => apiRequest("/projects/") });
  const { data: depts = [] } = useQuery({ queryKey: ["hrm-depts"], queryFn: () => apiRequest("/hrm/departments") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  const activeProjId = selectedId || projects[0]?.id;
  const { data: tasks = [], refetch: refetchTasks } = useQuery({
    queryKey: ["proj-tasks", activeProjId],
    queryFn: () => apiRequest(`/projects/${activeProjId}/tasks`),
    enabled: !!activeProjId,
  });

  const { data: comments = [], refetch: refetchComments } = useQuery({
    queryKey: ["task-comments", commentTaskId],
    queryFn: () => apiRequest(`/projects/tasks/${commentTaskId}/comments`),
    enabled: !!commentTaskId,
  });

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/projects/", {
      method: "POST",
      body: JSON.stringify({
        code: pCode,
        name: pName,
        deadline: pDeadline,
        budget: Number(pBudget || 0),
        department_id: pDeptId ? Number(pDeptId) : null,
      }),
    });
    setPCode("");
    setPName("");
    setBanner("Project created.");
    refetchProjs();
  };

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjId) return;
    await apiRequest("/projects/tasks", {
      method: "POST",
      body: JSON.stringify({
        project_id: activeProjId,
        title: tTitle,
        due_date: tDue,
        priority: tPriority,
        assigned_employee_id: tAssignee ? Number(tAssignee) : null,
        estimated_hours: Number(tHours || 8),
      }),
    });
    setTTitle("");
    setBanner("Task added.");
    refetchTasks();
    refetchProjs();
  };

  const updateTaskStatus = async (taskId: number, statusVal: string) => {
    const progress = statusVal === "done" ? 100 : statusVal === "review" ? 80 : statusVal === "in_progress" ? 45 : 0;
    await apiRequest(`/projects/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: statusVal, progress_percent: progress }),
    });
    refetchTasks();
    refetchProjs();
  };

  const addComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentTaskId || !commentText.trim()) return;
    await apiRequest(`/projects/tasks/${commentTaskId}/comments?content=${encodeURIComponent(commentText)}`, {
      method: "POST",
    });
    setCommentText("");
    refetchComments();
  };

  const columns: { key: string; label: string }[] = [
    { key: "todo", label: "To Do" },
    { key: "in_progress", label: "In Progress" },
    { key: "review", label: "In Review" },
    { key: "done", label: "Done" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Project & Task Management"
        subtitle="Kanban task boards, budgets, team allocations, and live progress tracking"
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant={viewMode === "board" ? "primary" : "outline"} onClick={() => setViewMode("board")}>
              <LayoutGrid className="h-3.5 w-3.5" /> Board
            </Button>
            <Button size="sm" variant={viewMode === "list" ? "primary" : "outline"} onClick={() => setViewMode("list")}>
              <List className="h-3.5 w-3.5" /> List
            </Button>
          </div>
        }
      />
      <StatusBanner type="success" message={banner} />

      {hasPermission("projects:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Launch New Project</h3>
          <form onSubmit={createProject} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
            <Input required placeholder="Code (e.g. PRJ-01)" value={pCode} onChange={(e) => setPCode(e.target.value)} />
            <Input required className="sm:col-span-2" placeholder="Project name" value={pName} onChange={(e) => setPName(e.target.value)} />
            <Select value={pDeptId} onChange={(e) => setPDeptId(e.target.value)}>
              <option value="">Department...</option>
              {depts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Input type="number" min="0" placeholder="Budget ($)" value={pBudget} onChange={(e) => setPBudget(e.target.value)} />
            <Input required type="date" value={pDeadline} onChange={(e) => setPDeadline(e.target.value)} />
            <Button type="submit" className="sm:col-span-6 sm:w-48"><Plus className="h-4 w-4" /> Create Project</Button>
          </form>
        </Card>
      )}

      {projects.length === 0 ? (
        <EmptyState title="No projects created yet" description="Launch your first project above to organize tasks and track deadlines." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {projects.map((p: any) => (
            <Card
              key={p.id}
              className={`cursor-pointer transition ${activeProjId === p.id ? "ring-2 ring-[#524639] dark:ring-[#e0d9d3]" : ""}`}
            >
              <div onClick={() => setSelectedId(p.id)}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{p.code} — {p.name}</span>
                  <Badge tone={p.status === "delayed" ? "danger" : p.status === "completed" ? "success" : "primary"}>{p.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-[#524639]/75 dark:text-[#9f958a]">
                  {p.department_name} • Budget: ${p.budget.toLocaleString()} • Deadline: {p.deadline} • Overdue: {p.overdue_tasks}
                </p>
                <div className="mt-3 h-2 w-full rounded-full bg-[#9f958a]/30">
                  <div className="h-2 rounded-full bg-[#524639] dark:bg-[#918574]" style={{ width: `${p.progress_percent}%` }} />
                </div>
                <p className="mt-1 text-right text-[11px] font-semibold">{p.progress_percent}% complete</p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {activeProjId && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Tasks ({tasks.length})</h3>
          </div>

          {hasPermission("projects:write") && (
            <form onSubmit={createTask} className="grid grid-cols-1 gap-2 sm:grid-cols-6">
              <Input required className="sm:col-span-2" placeholder="New task title..." value={tTitle} onChange={(e) => setTTitle(e.target.value)} />
              <Select value={tAssignee} onChange={(e) => setTAssignee(e.target.value)}>
                <option value="">Assignee...</option>
                {emps.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
              </Select>
              <Select value={tPriority} onChange={(e) => setTPriority(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
              <Input required type="date" value={tDue} onChange={(e) => setTDue(e.target.value)} />
              <div className="flex gap-2">
                <Input type="number" min="1" className="w-20" placeholder="Hrs" value={tHours} onChange={(e) => setTHours(e.target.value)} />
                <Button size="sm" type="submit" className="flex-1"><Plus className="h-3.5 w-3.5" /> Add</Button>
              </div>
            </form>
          )}

          {tasks.length === 0 ? (
            <EmptyState title="No tasks in this project" description="Add tasks above to start tracking work." />
          ) : viewMode === "board" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              {columns.map((col) => {
                const colTasks = tasks.filter((t: any) => t.status === col.key);
                return (
                  <div key={col.key} className="rounded-xl border border-[#9f958a]/30 bg-white/35 p-3 dark:bg-black/20">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-xs font-bold">{col.label}</span>
                      <Badge tone="neutral">{colTasks.length}</Badge>
                    </div>
                    <div className="space-y-2.5">
                      {colTasks.map((t: any) => (
                        <div key={t.id} className="rounded-xl border border-[#9f958a]/25 bg-white/75 p-2.5 text-xs shadow-sm dark:bg-[#231f1b]">
                          <div className="flex items-start justify-between gap-1">
                            <p className="font-semibold">{t.title}</p>
                            {t.is_overdue && <Badge tone="danger">Late</Badge>}
                          </div>
                          <p className="mt-1 text-[11px] text-[#64748B]">{t.assignee_name} • {t.due_date}</p>
                          <div className="mt-2 flex items-center justify-between gap-1">
                            <Select
                              className="py-1 text-[11px]"
                              value={t.status}
                              onChange={(e) => updateTaskStatus(t.id, e.target.value)}
                            >
                              {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                            </Select>
                            <button
                              onClick={() => setCommentTaskId(t.id)}
                              className="rounded-lg p-1.5 hover:bg-black/10"
                              title="Task comments"
                            >
                              <MessageSquare className="h-3.5 w-3.5 text-[#918574]" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {tasks.map((t: any) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <p className="font-semibold">{t.title} {t.is_overdue && <Badge tone="danger">Overdue</Badge>}</p>
                    <p className="text-[11px] text-[#64748B]">Assignee: {t.assignee_name} • Due: {t.due_date} • Priority: {t.priority} • Est: {t.estimated_hours}h</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select className="w-32 py-1 text-xs" value={t.status} onChange={(e) => updateTaskStatus(t.id, e.target.value)}>
                      {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </Select>
                    <Button size="sm" variant="outline" onClick={() => setCommentTaskId(t.id)}>
                      <MessageSquare className="h-3.5 w-3.5" /> Notes
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {commentTaskId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="liquid-glass-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#9f958a]/25 pb-2">
              <h3 className="font-editorial text-xl font-bold">Task Notes & Updates</h3>
              <button onClick={() => setCommentTaskId(null)} className="rounded-lg p-1 hover:bg-black/10"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-52 space-y-2 overflow-y-auto text-xs">
              {comments.length === 0 ? (
                <p className="text-[#918574]">No comments yet.</p>
              ) : (
                comments.map((c: any) => (
                  <div key={c.id} className="rounded-xl border border-[#9f958a]/25 bg-white/40 p-2.5 dark:bg-black/25">
                    <p>{c.content}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={addComment} className="flex gap-2">
              <Input required placeholder="Write an update..." value={commentText} onChange={(e) => setCommentText(e.target.value)} />
              <Button size="sm" type="submit">Post</Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function DocumentsPage() {
  const { hasPermission } = useAuth();
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("hr_policy");
  const [file, setFile] = useState<File | null>(null);
  const [versionTargetId, setVersionTargetId] = useState<string>("");
  const [viewingDoc, setViewingDoc] = useState<any | null>(null);
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: docs = [], refetch } = useQuery({
    queryKey: ["docs", q],
    queryFn: () => apiRequest(`/documents/${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  });

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setErr("");
    setBanner("");
    try {
      const fd = new FormData();
      fd.append("title", title || file.name);
      fd.append("category", category);
      if (versionTargetId) fd.append("document_id", versionTargetId);
      fd.append("file", file);
      const res = await apiRequest("/documents/upload", { method: "POST", body: fd });
      setTitle("");
      setFile(null);
      setVersionTargetId("");
      setBanner(`Uploaded '${res.title}' v${res.version} and indexed ${res.chunks_indexed} semantic clauses.`);
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const openViewer = async (id: number) => {
    const res = await apiRequest(`/documents/${id}/content`);
    setViewingDoc(res);
  };

  const deleteDoc = async (id: number) => {
    await apiRequest(`/documents/${id}`, { method: "DELETE" });
    setBanner("Document removed.");
    refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enterprise Document Management"
        subtitle="Versioned policies, contracts, rulebooks, full-text search, and automatic RAG indexing"
        actions={
          <Input className="w-64" placeholder="Full-text search documents..." value={q} onChange={(e) => setQ(e.target.value)} />
        }
      />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {hasPermission("documents:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Upload & Index Document (PDF, DOCX, TXT, CSV)</h3>
          <form onSubmit={handleUpload} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <Input placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="hr_policy">HR Policy</option>
              <option value="rulebook">Rulebook</option>
              <option value="contract">Contract</option>
              <option value="financial">Financial Document</option>
              <option value="sop">SOP</option>
            </Select>
            <Select value={versionTargetId} onChange={(e) => setVersionTargetId(e.target.value)}>
              <option value="">New Document</option>
              {docs.map((d: any) => <option key={d.id} value={d.id}>New Version of: {d.title}</option>)}
            </Select>
            <input type="file" required accept=".pdf,.docx,.txt,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs file:mr-2 file:rounded-full file:border file:border-[#918574]/40 file:bg-[#e0d9d3]/70 file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-[#524639]" />
            <Button type="submit"><Upload className="h-4 w-4" /> Upload & Index</Button>
          </form>
        </Card>
      )}

      {docs.length === 0 ? (
        <EmptyState title="No documents uploaded yet" description="Upload a policy, contract, or SOP above to index it for AI Copilot & Policy Intelligence." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {docs.map((d: any) => (
            <Card key={d.id} className="space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="text-sm font-bold">{d.title}</h4>
                  <p className="text-[11px] text-[#918574]">{d.file_name} • v{d.current_version_number} • {d.category}</p>
                </div>
                <Badge tone={d.is_policy_analyzed ? "success" : "warning"}>
                  {d.is_policy_analyzed ? "Policy Analyzed" : "Pending Analysis"}
                </Badge>
              </div>
              <p className="line-clamp-3 text-xs text-[#524639]/80 dark:text-[#9f958a]">{d.excerpt}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => openViewer(d.id)}>
                  <Eye className="h-3.5 w-3.5" /> Read & Versions
                </Button>
                <a href={`/api/v1/documents/${d.id}/download`} className="liquid-glass-btn liquid-glass-btn-outline inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium">
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                {hasPermission("documents:write") && (
                  <Button size="sm" variant="ghost" onClick={() => deleteDoc(d.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-[#9E3B33]" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {viewingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="liquid-glass-card w-full max-w-2xl rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#9f958a]/25 pb-2">
              <div>
                <h3 className="font-editorial text-2xl font-bold">{viewingDoc.title}</h3>
                <p className="text-xs text-[#918574]">v{viewingDoc.current_version_number} • {viewingDoc.category}</p>
              </div>
              <button onClick={() => setViewingDoc(null)} className="rounded-lg p-1 hover:bg-black/10"><X className="h-4 w-4" /></button>
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-[#9f958a]/25 bg-white/60 p-4 text-xs leading-relaxed dark:bg-black/30">
              {viewingDoc.extracted_text || "No text extracted."}
            </pre>
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#918574]">Version History</p>
              {viewingDoc.versions.map((v: any) => (
                <div key={v.version_number} className="flex justify-between rounded-lg bg-white/30 px-3 py-1.5 dark:bg-black/20">
                  <span>v{v.version_number} — {v.file_name}</span>
                  <span className="font-mono text-[10px] text-[#918574]">{v.checksum_sha256.slice(0, 12)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
