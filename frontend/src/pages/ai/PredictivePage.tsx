import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BrainCircuit, Info } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiRequest } from "@/lib/api";
import { Badge, Card, PageHeader } from "@/components/ui/primitives";

export function PredictivePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["predictive-ml"],
    queryFn: () => apiRequest("/ai/predictive"),
  });

  if (isLoading || !data) {
    return <div className="py-16 text-center text-sm text-slate-500">Training & evaluating ML models...</div>;
  }

  const cf = data.cash_flow_forecast;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Predictive Business Intelligence"
        subtitle="Scikit-Learn & XGBoost forecasting with uncertainty bounds, feature drivers, and data-sufficiency guards"
      />

      {/* Cash Flow & Expense Forecast */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-[#918574]" />
            <h3 className="text-sm font-bold">Cash Flow & Expense Forecast ({cf.model})</h3>
          </div>
          <Badge tone={cf.sufficient_data ? "success" : "warning"}>
            {cf.historical_months_count} months history ({cf.sufficient_data ? "Sufficient Baseline" : "Low Sample Warning"})
          </Badge>
        </div>

        <div className="rounded-xl border border-[#9f958a]/30 bg-white/40 px-3.5 py-2.5 text-xs text-[#524639] backdrop-blur-sm dark:border-[#9f958a]/20 dark:bg-black/25 dark:text-[#e0d9d3]">
          <Info className="mr-1.5 inline h-3.5 w-3.5 text-[#524639] dark:text-[#9f958a]" />
          <strong>Model Limitations:</strong> {cf.limitations}
        </div>

        <div className="h-72">
          {cf.series.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#918574]/40 text-center text-xs text-[#918574]">
              <p className="font-semibold">No financial history yet</p>
              <p className="mt-1">Add income or expense transactions in Finance to generate cash-flow forecasts.</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={cf.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(145,133,116,0.28)" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#524639" }} />
                <YAxis tick={{ fontSize: 11, fill: "#524639" }} />
                <Tooltip />
                <Line type="monotone" dataKey="income" stroke="#3F6A4F" strokeWidth={2.2} name="Revenue ($)" />
                <Line type="monotone" dataKey="expenses" stroke="#9E3B33" strokeWidth={2.2} name="Expenses ($)" />
                <Line type="monotone" dataKey="net_cash_flow" stroke="#524639" strokeWidth={2.8} name="Net Cash Flow ($)" />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span className="font-semibold text-[#64748B]">Contributing Factors:</span>
          {cf.contributing_factors.map((f: string) => (
            <Badge key={f} tone="primary">
              {f}
            </Badge>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Inventory Demand & Stockout Prediction */}
        <Card>
          <h3 className="mb-3 text-sm font-bold">Inventory Demand & Stockout Prediction</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                <tr>
                  <th className="py-2">SKU</th>
                  <th className="py-2">Stock</th>
                  <th className="py-2">Daily Burn</th>
                  <th className="py-2">Stockout In</th>
                  <th className="py-2">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.inventory_demand.map((item: any) => (
                  <tr key={item.product_id}>
                    <td className="py-2.5 font-medium">{item.name}</td>
                    <td className="py-2.5">{item.current_stock}</td>
                    <td className="py-2.5">{item.estimated_daily_demand}/day</td>
                    <td className="py-2.5">{item.predicted_days_to_stockout} days</td>
                    <td className="py-2.5">
                      <Badge tone={item.risk_level === "critical" ? "danger" : item.risk_level === "high" ? "warning" : "success"}>
                        {item.risk_level}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Project Delay Risk (RandomForest) */}
        <Card>
          <h3 className="mb-3 text-sm font-bold">Project Delay Risk Prediction (RandomForest)</h3>
          <div className="space-y-3">
            {data.project_delay_predictions.map((p: any) => (
              <div key={p.project_id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{p.code} — {p.name}</span>
                  <Badge tone={p.risk_band === "high" ? "danger" : p.risk_band === "medium" ? "warning" : "success"}>
                    {Math.round(p.delay_probability * 100)}% delay risk
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-[#64748B]">
                  Progress: {p.progress_percent}% • Days remaining: {p.days_remaining} • Overdue tasks: {p.overdue_tasks}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Employee Workload */}
        <Card>
          <h3 className="mb-3 text-sm font-bold">Employee Workload Analytics</h3>
          <div className="space-y-2.5">
            {data.employee_workload.map((w: any) => (
              <div key={w.employee_id} className="flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium">{w.name}</p>
                  <p className="text-[11px] text-[#64748B]">{w.open_tasks} open task(s) • {w.allocated_hours}h allocated</p>
                </div>
                <Badge tone={w.status === "overloaded" ? "danger" : w.status === "optimal" ? "success" : "neutral"}>
                  {w.utilization_percent}% ({w.status})
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        {/* Anomaly Detection */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold">Unusual Transaction Detection</h3>
            <Badge tone="accent">{data.unusual_transactions.model}</Badge>
          </div>
          {data.unusual_transactions.anomalies.length === 0 ? (
            <p className="text-xs text-slate-400">No anomalous transactions detected.</p>
          ) : (
            <div className="space-y-2.5">
              {data.unusual_transactions.anomalies.map((a: any) => (
                <div key={a.id} className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/50 p-3 text-xs dark:border-red-900/50 dark:bg-red-950/20">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
                    <div>
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-[11px] text-[#64748B]">{a.category || "Expense"} • {a.date || "Recent"}</p>
                    </div>
                  </div>
                  <span className="font-bold text-[#DC2626]">${Number(a.amount).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
