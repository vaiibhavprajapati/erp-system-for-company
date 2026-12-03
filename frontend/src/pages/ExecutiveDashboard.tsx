import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  DollarSign,
  Download,
  FileText,
  FileWarning,
  FolderKanban,
  Package,
  RefreshCw,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, PageHeader, StatCard } from "@/components/ui/primitives";

export function ExecutiveDashboard() {
  const navigate = useNavigate();
  const { company } = useAuth();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["executive-dashboard"],
    queryFn: () => apiRequest("/dashboard/executive"),
  });

  if (isLoading) {
    return <div className="py-20 text-center text-sm text-slate-500">Loading workspace telemetry...</div>;
  }
  if (error || !data) {
    return <div className="rounded-xl bg-red-50 p-6 text-sm text-red-600">Unable to load executive dashboard.</div>;
  }

  const k = data.kpis;
  const isEmptyWorkspace =
    k.total_employees === 0 &&
    k.monthly_revenue === 0 &&
    k.monthly_expenses === 0 &&
    k.active_projects === 0 &&
    k.total_skus === 0 &&
    k.pending_invoices === 0;

  const exportSummaryCsv = () => {
    const rows = [
      ["Metric", "Value"],
      ["Workspace", company?.name || ""],
      ["Total Employees", k.total_employees],
      ["Attendance Today", k.attendance_today],
      ["Monthly Revenue", k.monthly_revenue],
      ["Monthly Expenses", k.monthly_expenses],
      ["Pending Invoices", k.pending_invoices],
      ["Overdue Invoices", k.overdue_invoices],
      ["Active Projects", k.active_projects],
      ["Delayed Projects", k.delayed_projects],
      ["Total SKUs", k.total_skus],
      ["Low Stock SKUs", k.low_stock_count],
      ["Unresolved Policy Conflicts", k.unresolved_policy_conflicts],
      ["Pending Approvals", k.pending_approvals],
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexora-executive-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive AI Command Center"
        subtitle="Real-time operational telemetry computed strictly from the records you enter"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </Button>
            <Button size="sm" variant="secondary" onClick={exportSummaryCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </>
        }
      />

      {isEmptyWorkspace && (
        <Card className="space-y-4 border-[#918574]/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-editorial text-2xl font-bold">Your Workspace Starts Clean</h3>
              <p className="text-xs text-[#524639]/80 dark:text-[#9f958a]">
                No pre-loaded or sample data is shown. Add your own records below and all charts, KPIs, and AI insights will populate live from your data.
              </p>
            </div>
            <Badge tone="accent">0 Records</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { title: "1. Add Departments & Team", desc: "Create departments, roles, and register employees", route: "/hrm", icon: <Users className="h-4 w-4" /> },
              { title: "2. Record Income & Expenses", desc: "Log revenue, expenses, invoices, and budgets", route: "/finance", icon: <DollarSign className="h-4 w-4" /> },
              { title: "3. Set Up Inventory & SKUs", desc: "Add warehouses, stock levels, and suppliers", route: "/inventory", icon: <Package className="h-4 w-4" /> },
              { title: "4. Launch Projects & Tasks", desc: "Track deliverables, deadlines, and progress", route: "/projects", icon: <FolderKanban className="h-4 w-4" /> },
              { title: "5. Upload Policies & Docs", desc: "Index company PDFs/DOCX for AI Copilot & checks", route: "/documents", icon: <FileText className="h-4 w-4" /> },
              { title: "6. Invite Your Team", desc: "Share your workspace join code or send invites", route: "/admin/rbac", icon: <UserPlus className="h-4 w-4" /> },
            ].map((item) => (
              <button
                key={item.route}
                onClick={() => navigate(item.route)}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#9f958a]/30 bg-white/45 p-3.5 text-left transition hover:bg-white/75 dark:border-[#9f958a]/20 dark:bg-black/25 dark:hover:bg-black/40"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {item.icon}
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-[#524639]/75 dark:text-[#9f958a]">{item.desc}</p>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#918574]" />
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Employees"
          value={k.total_employees}
          subtext={`${k.attendance_today} checked in today`}
          icon={<Users className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Monthly Revenue"
          value={`$${Number(k.monthly_revenue).toLocaleString()}`}
          subtext={`Expenses: $${Number(k.monthly_expenses).toLocaleString()}`}
          icon={<DollarSign className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Active Projects"
          value={k.active_projects}
          subtext={`${k.delayed_projects} delayed / behind deadline`}
          icon={<FolderKanban className="h-5 w-5" />}
          tone={k.delayed_projects > 0 ? "warning" : "primary"}
        />
        <StatCard
          label="Inventory & Pending"
          value={`${k.total_skus} SKUs`}
          subtext={`${k.low_stock_count} low stock • ${k.pending_approvals} approvals`}
          icon={<Package className="h-5 w-5" />}
          tone={k.low_stock_count > 0 ? "danger" : "accent"}
        />
      </div>

      {/* Secondary Risk & Compliance Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-center justify-between py-4">
          <div>
            <p className="text-xs text-[#524639]/75 dark:text-[#9f958a]">Pending / Overdue Invoices</p>
            <p className="text-lg font-bold">
              {k.pending_invoices} pending <span className="text-sm font-medium text-[#9E3B33] dark:text-[#F2ABA4]">({k.overdue_invoices} overdue)</span>
            </p>
          </div>
          <TrendingUp className="h-5 w-5 text-[#524639] dark:text-[#e0d9d3]" />
        </Card>
        <Card className="flex items-center justify-between py-4">
          <div>
            <p className="text-xs text-[#524639]/75 dark:text-[#9f958a]">Unresolved Policy Conflicts</p>
            <p className="text-lg font-bold">{k.unresolved_policy_conflicts}</p>
          </div>
          <FileWarning className={`h-5 w-5 ${k.unresolved_policy_conflicts > 0 ? "text-[#9E3B33]" : "text-[#3F6A4F]"}`} />
        </Card>
        <Card className="flex items-center justify-between py-4">
          <div>
            <p className="text-xs text-[#524639]/75 dark:text-[#9f958a]">Pending Workflow Approvals</p>
            <p className="text-lg font-bold">{k.pending_approvals}</p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-[#918574]" />
        </Card>
      </div>

      {/* Charts + AI Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h3 className="mb-4 text-sm font-semibold">Revenue vs Operating Expenses</h3>
          {data.revenue_vs_expenses.length === 0 ? (
            <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-dashed border-[#918574]/40 text-center text-xs text-[#918574]">
              <p className="font-semibold">No financial transactions recorded yet</p>
              <p className="mt-1">Record income, expenses, or settle invoices in Finance to populate cash flow charts.</p>
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.revenue_vs_expenses}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(145,133,116,0.28)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#524639" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#524639" }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" stroke="#524639" fill="#524639" fillOpacity={0.22} name="Revenue" />
                  <Area type="monotone" dataKey="expenses" stroke="#918574" fill="#918574" fillOpacity={0.25} name="Expenses" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#918574]" />
            <h3 className="text-sm font-semibold">AI-Generated Business Insights</h3>
          </div>
          <div className="space-y-3">
            {data.ai_insights.length === 0 ? (
              <p className="text-xs text-[#9f958a]">No alerts or anomalies yet. Insights appear automatically as you add business data.</p>
            ) : (
              data.ai_insights.map((ins: any, i: number) => (
                <div key={i} className="rounded-xl border border-[#9f958a]/30 bg-white/40 p-3 text-xs backdrop-blur-md dark:border-[#9f958a]/20 dark:bg-black/25">
                  <div className="mb-1 flex items-center justify-between">
                    <Badge tone={ins.severity === "danger" ? "danger" : ins.severity === "warning" ? "warning" : "primary"}>
                      {ins.severity}
                    </Badge>
                    <span className="text-[10px] text-[#918574]">{ins.source}</span>
                  </div>
                  <p className="leading-relaxed text-[#171614] dark:text-[#e0d9d3]">{ins.message}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Department Performance */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Department Performance & Spend</h3>
          <span className="text-xs text-[#524639]/75 dark:text-[#9f958a]">Expenses vs Headcount</span>
        </div>
        {data.department_performance.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center rounded-xl border border-dashed border-[#918574]/40 text-center text-xs text-[#918574]">
            <p className="font-semibold">No departments created yet</p>
            <p className="mt-1">Create departments in Human Resources to track headcount, spend, and project progress.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.department_performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(145,133,116,0.28)" />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: "#524639" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#524639" }} />
                  <Tooltip />
                  <Bar dataKey="expenses" fill="#524639" radius={[8, 8, 0, 0]} name="Expenses ($)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#9f958a]/30 text-[#524639]/75 dark:text-[#9f958a]">
                  <tr>
                    <th className="py-2">Department</th>
                    <th className="py-2">Headcount</th>
                    <th className="py-2">Expenses</th>
                    <th className="py-2">Avg Project Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#9f958a]/20">
                  {data.department_performance.map((d: any) => (
                    <tr key={d.department}>
                      <td className="py-2.5 font-medium">{d.department}</td>
                      <td className="py-2.5">{d.headcount}</td>
                      <td className="py-2.5">${Number(d.expenses).toLocaleString()}</td>
                      <td className="py-2.5">
                        <Badge tone={d.project_progress >= 70 ? "success" : "warning"}>{d.project_progress}%</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
