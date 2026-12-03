import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Check, GitBranch, Play, RefreshCw, X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Badge, Button, Card, EmptyState, PageHeader, StatusBanner } from "@/components/ui/primitives";

export function MonitoringPage() {
  const [banner, setBanner] = useState("");
  const [scanning, setScanning] = useState(false);

  const { data: notifications = [], refetch } = useQuery({
    queryKey: ["monitoring-notifs"],
    queryFn: () => apiRequest("/ai/notifications"),
  });

  const runScan = async () => {
    setScanning(true);
    try {
      const res = await apiRequest("/ai/monitoring/scan", { method: "POST" });
      setBanner(`Proactive monitoring scan completed: ${res.alerts_detected} rule condition(s) active.`);
      refetch();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Proactive AI Monitoring Engine"
        subtitle="Continuous rule evaluation across HR compliance, budgets, inventory thresholds, deadlines, and anomalies"
        actions={
          <Button onClick={runScan} disabled={scanning}>
            <Activity className="h-4 w-4" />
            {scanning ? "Scanning..." : "Run Live Telemetry Scan"}
          </Button>
        }
      />

      <StatusBanner type="success" message={banner} />

      <div className="space-y-3">
        {notifications.length === 0 ? (
          <EmptyState
            title="No active alerts"
            description="Your workspace has no triggered monitoring alerts. Add data and run a telemetry scan to check thresholds."
          />
        ) : (
          notifications.map((n: any) => (
            <Card key={n.id} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone={n.severity === "critical" ? "danger" : "warning"}>{n.severity.toUpperCase()}</Badge>
                <span className="text-sm font-bold">{n.title}</span>
              </div>
              <Badge tone="primary">{n.responsible_department}</Badge>
            </div>
            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
              <div>
                <p className="font-semibold text-[#64748B]">What Happened</p>
                <p className="mt-0.5">{n.what_happened}</p>
              </div>
              <div>
                <p className="font-semibold text-[#64748B]">Why It Matters</p>
                <p className="mt-0.5">{n.why_it_matters}</p>
              </div>
              <div>
                <p className="font-semibold text-[#524639] dark:text-[#e0d9d3]">Recommended Action</p>
                <p className="mt-0.5">{n.recommended_action}</p>
              </div>
            </div>
          </Card>
          ))
        )}
      </div>
    </div>
  );
}

export function WorkflowsPage() {
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");

  const { data: definitions = [] } = useQuery({
    queryKey: ["wf-defs"],
    queryFn: () => apiRequest("/workflows/definitions"),
  });

  const { data: executions = [], refetch: refetchExecs } = useQuery({
    queryKey: ["wf-execs"],
    queryFn: () => apiRequest("/workflows/executions"),
  });

  const trigger = async (id: number) => {
    setError("");
    try {
      const res = await apiRequest(`/workflows/${id}/trigger`, {
        method: "POST",
        body: JSON.stringify({ context_data: {} }),
      });
      setBanner(`Workflow execution #${res.execution_id} is now '${res.status}'.`);
      refetchExecs();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const decide = async (execId: number, decision: string) => {
    setError("");
    try {
      const res = await apiRequest(`/workflows/executions/${execId}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      setBanner(`Execution #${execId} updated to '${res.status}'.`);
      refetchExecs();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const retry = async (execId: number) => {
    await apiRequest(`/workflows/executions/${execId}/retry`, { method: "POST" });
    refetchExecs();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Workflow Automation Engine"
        subtitle="Configurable multi-step automations with role-based human approval gates, retries, and audit logs"
      />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={error} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {definitions.map((wf: any) => (
          <Card key={wf.id} className="space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[#918574]" />
                <h3 className="text-sm font-bold">{wf.name}</h3>
              </div>
              <Badge tone="accent">Approver: {wf.approval_role}</Badge>
            </div>
            <p className="text-xs text-[#64748B]">{wf.description}</p>
            <div className="flex flex-wrap gap-1.5">
              {wf.steps.map((s: any) => (
                <Badge key={s.step} tone={s.type === "human_approval" ? "warning" : "neutral"}>
                  {s.step}. {s.name}
                </Badge>
              ))}
            </div>
            <Button size="sm" onClick={() => trigger(wf.id)}>
              <Play className="h-3.5 w-3.5" /> Trigger Workflow
            </Button>
          </Card>
        ))}
      </div>

      <Card>
        <h3 className="mb-3 text-sm font-bold">Workflow Execution History</h3>
        <div className="space-y-2.5">
          {executions.map((ex: any) => (
            <div key={ex.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
              <div>
                <p className="font-semibold">
                  #{ex.id} — {ex.workflow_name}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Step {ex.current_step} • Retries: {ex.retry_count}
                  {ex.context_data?.created_purchase_orders && ` • Created POs: ${ex.context_data.created_purchase_orders.join(", ")}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={ex.status === "completed" ? "success" : ex.status === "awaiting_approval" ? "warning" : "danger"}>
                  {ex.status}
                </Badge>
                {ex.status === "awaiting_approval" && (
                  <>
                    <Button size="sm" variant="success" onClick={() => decide(ex.id, "approved")}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => decide(ex.id, "rejected")}>
                      <X className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </>
                )}
                {ex.status === "failed" && (
                  <Button size="sm" variant="outline" onClick={() => retry(ex.id)}>
                    <RefreshCw className="h-3.5 w-3.5" /> Retry
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
