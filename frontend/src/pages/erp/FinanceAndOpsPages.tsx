import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Download, Plus, Upload } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, Input, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

export function FinancePage() {
  const { hasPermission } = useAuth();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Cloud Infrastructure");
  const [amount, setAmount] = useState("");
  const [banner, setBanner] = useState("");

  const { data: report } = useQuery({ queryKey: ["fin-summary"], queryFn: () => apiRequest("/finance/reports/summary") });
  const { data: invoices = [], refetch: refetchInvs } = useQuery({ queryKey: ["fin-invs"], queryFn: () => apiRequest("/finance/invoices") });
  const { data: expenses = [], refetch: refetchExps } = useQuery({ queryKey: ["fin-exps"], queryFn: () => apiRequest("/finance/expenses") });
  const { data: budgets = [] } = useQuery({ queryKey: ["fin-budgets"], queryFn: () => apiRequest("/finance/budgets") });

  const submitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest("/finance/expenses", {
      method: "POST",
      body: JSON.stringify({ title, category, amount: Number(amount) }),
    });
    setTitle("");
    setAmount("");
    setBanner(res.is_anomaly ? "Expense recorded and flagged as statistical anomaly for Finance review." : "Expense submitted for approval.");
    refetchExps();
  };

  const decideExpense = async (id: number, decision: string) => {
    await apiRequest(`/finance/expenses/${id}/decision?decision=${decision}`, { method: "POST" });
    refetchExps();
  };

  const payInvoice = async (id: number) => {
    await apiRequest(`/finance/invoices/${id}/pay`, { method: "POST" });
    refetchInvs();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Finance & Accounting" subtitle="P&L, Cash Flow, Accounts Receivable/Payable, Budgets, and Expense Approvals" />
      <StatusBanner type="success" message={banner} />

      {report && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Card><p className="text-xs text-[#64748B]">Total Revenue</p><p className="mt-1 text-xl font-bold text-[#16A34A]">${report.profit_and_loss.total_revenue.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Operating Expenses</p><p className="mt-1 text-xl font-bold text-[#DC2626]">${report.profit_and_loss.total_operating_expenses.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Net Profit</p><p className="mt-1 text-xl font-bold">${report.profit_and_loss.net_profit.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#918574]">Net Margin</p><p className="mt-1 text-xl font-bold text-[#524639] dark:text-[#e0d9d3]">{report.profit_and_loss.margin_percent}%</p></Card>
        </div>
      )}

      {hasPermission("finance:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Submit Expense</h3>
          <form onSubmit={submitExpense} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input required placeholder="Expense title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input required placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
            <Input required type="number" step="0.01" placeholder="Amount ($)" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Button type="submit"><Plus className="h-4 w-4" /> Submit Expense</Button>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Invoices (AR & AP)</h3>
          <div className="space-y-2.5 text-xs">
            {invoices.map((inv: any) => (
              <div key={inv.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold">{inv.invoice_number} — {inv.counterparty}</p>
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
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold">Expense Claims & Budgets</h3>
          <div className="space-y-2.5 text-xs">
            {expenses.slice(0, 6).map((e: any) => (
              <div key={e.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold">{e.title} {e.is_anomaly && <Badge tone="danger">Anomaly</Badge>}</p>
                  <p className="text-[11px] text-[#64748B]">{e.department_name} • {e.category}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">${e.amount.toLocaleString()}</span>
                  <Badge tone={e.status === "approved" ? "success" : e.status === "pending" ? "warning" : "danger"}>{e.status}</Badge>
                  {e.status === "pending" && hasPermission("finance:approve") && (
                    <Button size="sm" variant="success" onClick={() => decideExpense(e.id, "approved")}><Check className="h-3 w-3" /></Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <h4 className="mb-2 mt-5 text-xs font-bold uppercase text-[#64748B]">Department Budgets</h4>
          <div className="space-y-2 text-xs">
            {budgets.map((b: any) => (
              <div key={b.id} className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                <div className="flex justify-between">
                  <span className="font-medium">{b.department_name} — {b.category}</span>
                  <span>${b.spent_amount.toLocaleString()} / ${b.allocated_amount.toLocaleString()} ({b.utilization_percent}%)</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#9f958a]/30">
                  <div className={`h-1.5 rounded-full ${b.utilization_percent >= b.alert_threshold_percent ? "bg-[#9E3B33]" : "bg-[#524639]"}`} style={{ width: `${Math.min(100, b.utilization_percent)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function InventoryPage() {
  const { hasPermission } = useAuth();
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Electronics");
  const [cost, setCost] = useState("");
  const [stock, setStock] = useState("25");
  const { data: products = [], refetch } = useQuery({ queryKey: ["inv-prods"], queryFn: () => apiRequest("/inventory/products") });
  const { data: val } = useQuery({ queryKey: ["inv-val"], queryFn: () => apiRequest("/inventory/valuation") });

  const addProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/inventory/products", {
      method: "POST",
      body: JSON.stringify({
        sku,
        name,
        category,
        unit_cost: Number(cost),
        current_stock: Number(stock),
        min_stock_level: 15,
      }),
    });
    setSku("");
    setName("");
    setCost("");
    refetch();
  };

  const adjust = async (productId: number, movementType: "in" | "out") => {
    await apiRequest("/inventory/movements", {
      method: "POST",
      body: JSON.stringify({ product_id: productId, movement_type: movementType, quantity: 5, reference: "MANUAL-ADJ" }),
    });
    refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Inventory & Warehouse Management" subtitle="SKU stock levels, valuation, reorder thresholds, and stock movements" />
      {hasPermission("inventory:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Register Product SKU</h3>
          <form onSubmit={addProduct} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
            <Input required placeholder="SKU (e.g. SNS-10)" value={sku} onChange={(e) => setSku(e.target.value)} />
            <Input required className="sm:col-span-2" placeholder="Product name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input required placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
            <Input required type="number" step="0.01" placeholder="Unit cost ($)" value={cost} onChange={(e) => setCost(e.target.value)} />
            <Button type="submit"><Plus className="h-4 w-4" /> Add SKU</Button>
          </form>
        </Card>
      )}
      {val && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Card><p className="text-xs text-[#64748B]">Total SKUs</p><p className="mt-1 text-xl font-bold">{val.total_skus}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Units in Stock</p><p className="mt-1 text-xl font-bold">{val.total_units}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Inventory Valuation</p><p className="mt-1 text-xl font-bold text-[#16A34A]">${val.total_valuation.toLocaleString()}</p></Card>
          <Card><p className="text-xs text-[#64748B]">Low Stock Alerts</p><p className="mt-1 text-xl font-bold text-[#DC2626]">{val.low_stock_count}</p></Card>
        </div>
      )}
      <Card>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
            <tr><th className="py-2">SKU</th><th className="py-2">Product</th><th className="py-2">Category</th><th className="py-2">Stock / Min</th><th className="py-2">Valuation</th><th className="py-2">Quick Adjust</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {products.map((p: any) => (
              <tr key={p.id}>
                <td className="py-2.5 font-mono text-[11px]">{p.sku}</td>
                <td className="py-2.5 font-semibold">{p.name}</td>
                <td className="py-2.5">{p.category}</td>
                <td className="py-2.5">
                  <Badge tone={p.is_low_stock ? "danger" : "success"}>{p.current_stock} / {p.min_stock_level} {p.unit}</Badge>
                </td>
                <td className="py-2.5">${p.valuation.toLocaleString()}</td>
                <td className="py-2.5 flex gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => adjust(p.id, "in")}>+5 In</Button>
                  <Button size="sm" variant="outline" onClick={() => adjust(p.id, "out")}>-5 Out</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function ProcurementPage() {
  const { hasPermission } = useAuth();
  const { data: orders = [], refetch } = useQuery({ queryKey: ["proc-orders"], queryFn: () => apiRequest("/procurement/orders") });
  const { data: vendors = [] } = useQuery({ queryKey: ["fin-vendors"], queryFn: () => apiRequest("/finance/vendors") });

  const approve = async (id: number) => {
    await apiRequest(`/procurement/orders/${id}/approve`, { method: "POST" });
    refetch();
  };
  const deliver = async (id: number) => {
    await apiRequest(`/procurement/orders/${id}/deliver`, { method: "POST" });
    refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Procurement & Vendor Management" subtitle="Purchase approvals, supplier orders, delivery receipts, and vendor performance" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold">Purchase Orders</h3>
          <div className="space-y-2.5 text-xs">
            {orders.map((po: any) => (
              <div key={po.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold">{po.po_number} — {po.vendor_name}</p>
                  <p className="text-[11px] text-[#64748B]">{po.notes || "Standard restock"} • Total: ${po.total_amount.toLocaleString()}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={po.status === "delivered" ? "success" : po.status === "ordered" ? "primary" : "warning"}>{po.status}</Badge>
                  {po.status === "pending_approval" && hasPermission("procurement:approve") && (
                    <Button size="sm" variant="success" onClick={() => approve(po.id)}>Approve PO</Button>
                  )}
                  {po.status === "ordered" && hasPermission("procurement:write") && (
                    <Button size="sm" variant="outline" onClick={() => deliver(po.id)}>Mark Delivered</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h3 className="mb-3 text-sm font-bold">Approved Suppliers</h3>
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
        </Card>
      </div>
    </div>
  );
}

export function ProjectsPage() {
  const { hasPermission } = useAuth();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pDeadline, setPDeadline] = useState("");
  const [tTitle, setTTitle] = useState("");
  const [tDue, setTDue] = useState("");
  const { data: projects = [], refetch: refetchProjs } = useQuery({ queryKey: ["projects"], queryFn: () => apiRequest("/projects/") });
  const activeProjId = selectedId || projects[0]?.id;
  const { data: tasks = [], refetch: refetchTasks } = useQuery({
    queryKey: ["proj-tasks", activeProjId],
    queryFn: () => apiRequest(`/projects/${activeProjId}/tasks`),
    enabled: !!activeProjId,
  });

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/projects/", {
      method: "POST",
      body: JSON.stringify({ code: pCode, name: pName, deadline: pDeadline, budget: 25000 }),
    });
    setPCode("");
    setPName("");
    refetchProjs();
  };

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjId) return;
    await apiRequest("/projects/tasks", {
      method: "POST",
      body: JSON.stringify({ project_id: activeProjId, title: tTitle, due_date: tDue, priority: "high" }),
    });
    setTTitle("");
    refetchTasks();
  };

  const markDone = async (taskId: number) => {
    await apiRequest(`/projects/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ status: "done", progress_percent: 100 }) });
    refetchTasks();
    refetchProjs();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Project & Task Management" subtitle="Portfolio progress, budgets, deadlines, and task execution" />
      {hasPermission("projects:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Launch New Project</h3>
          <form onSubmit={createProject} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input required placeholder="Code (e.g. PRJ-03)" value={pCode} onChange={(e) => setPCode(e.target.value)} />
            <Input required placeholder="Project name" value={pName} onChange={(e) => setPName(e.target.value)} />
            <Input required type="date" value={pDeadline} onChange={(e) => setPDeadline(e.target.value)} />
            <Button type="submit"><Plus className="h-4 w-4" /> Create Project</Button>
          </form>
        </Card>
      )}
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
              <p className="mt-1 text-xs text-[#524639]/75 dark:text-[#9f958a]">{p.department_name} • Deadline: {p.deadline} • Overdue tasks: {p.overdue_tasks}</p>
              <div className="mt-3 h-2 w-full rounded-full bg-[#9f958a]/30">
                <div className="h-2 rounded-full bg-[#524639] dark:bg-[#918574]" style={{ width: `${p.progress_percent}%` }} />
              </div>
              <p className="mt-1 text-right text-[11px] font-semibold">{p.progress_percent}% complete</p>
            </div>
          </Card>
        ))}
      </div>

      {activeProjId && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Project Tasks</h3>
            {hasPermission("projects:write") && (
              <form onSubmit={createTask} className="flex flex-wrap gap-2">
                <Input required className="w-56" placeholder="New task title..." value={tTitle} onChange={(e) => setTTitle(e.target.value)} />
                <Input required type="date" className="w-40" value={tDue} onChange={(e) => setTDue(e.target.value)} />
                <Button size="sm" type="submit"><Plus className="h-3.5 w-3.5" /> Add Task</Button>
              </form>
            )}
          </div>
          <div className="space-y-2 text-xs">
            {tasks.map((t: any) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold">{t.title} {t.is_overdue && <Badge tone="danger">Overdue</Badge>}</p>
                  <p className="text-[11px] text-[#64748B]">Assignee: {t.assignee_name} • Due: {t.due_date} • Priority: {t.priority}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={t.status === "done" ? "success" : "primary"}>{t.status} ({t.progress_percent}%)</Badge>
                  {t.status !== "done" && (
                    <Button size="sm" variant="outline" onClick={() => markDone(t.id)}>Complete</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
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
  const [banner, setBanner] = useState("");

  const { data: docs = [], refetch } = useQuery({
    queryKey: ["docs", q],
    queryFn: () => apiRequest(`/documents/${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  });

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.append("title", title || file.name);
    fd.append("category", category);
    fd.append("file", file);
    const res = await apiRequest("/documents/upload", { method: "POST", body: fd });
    setTitle("");
    setFile(null);
    setBanner(`Uploaded '${res.title}' v${res.version} and indexed ${res.chunks_indexed} semantic clauses.`);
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

      {hasPermission("documents:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Upload & Index Document (PDF, DOCX, TXT)</h3>
          <form onSubmit={handleUpload} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="hr_policy">HR Policy</option>
              <option value="rulebook">Rulebook</option>
              <option value="contract">Contract</option>
              <option value="financial">Financial Document</option>
              <option value="sop">SOP</option>
            </Select>
            <input type="file" required accept=".pdf,.docx,.txt,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs file:mr-2 file:rounded-full file:border file:border-[#918574]/40 file:bg-[#e0d9d3]/70 file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-[#524639]" />
            <Button type="submit"><Upload className="h-4 w-4" /> Upload & Index</Button>
          </form>
        </Card>
      )}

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
            <a href={`/api/v1/documents/${d.id}/download`} className="liquid-glass-btn liquid-glass-btn-outline inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium">
              <Download className="h-3.5 w-3.5" /> Download
            </a>
          </Card>
        ))}
      </div>
    </div>
  );
}
