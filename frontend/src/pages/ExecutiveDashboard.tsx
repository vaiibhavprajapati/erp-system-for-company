import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  FileWarning,
  FolderKanban,
  Package,
  Sparkles,
  TrendingUp,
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
import { Badge, Card, PageHeader, StatCard } from "@/components/ui/primitives";

export function ExecutiveDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["executive-dashboard"],
    queryFn: () => apiRequest("/dashboard/executive"),
  });

  if (isLoading) {
    return <div className="py-20 text-center text-sm text-slate-500">Loading company-wide telemetry...</div>;
  }
  if (error || !data) {
    return <div className="rounded-xl bg-red-50 p-6 text-sm text-red-600">Unable to load executive dashboard.</div>;
  }

  const k = data.kpis;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive AI Command Center"
        subtitle="Real-time operational telemetry, financial health, and verified AI business insights"
      />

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
        </Card>

        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#918574]" />
            <h3 className="text-sm font-semibold">AI-Generated Business Insights</h3>
          </div>
          <div className="space-y-3">
            {data.ai_insights.length === 0 ? (
              <p className="text-xs text-[#9f958a]">All operational indicators are nominal.</p>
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
      </Card>
    </div>
  );
}
