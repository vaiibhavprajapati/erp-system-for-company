import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, Play, ShieldCheck, Wrench } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Badge, Button, Card, PageHeader, StatusBanner } from "@/components/ui/primitives";

export function AgentsPage() {
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [output, setOutput] = useState<any | null>(null);
  const [error, setError] = useState("");

  const { data: agents = [], refetch } = useQuery({
    queryKey: ["ai-agents"],
    queryFn: () => apiRequest("/ai/agents"),
  });

  const runAgent = async (key: string, createDraftPo = false) => {
    setRunningKey(key);
    setError("");
    try {
      const res = await apiRequest(`/ai/agents/${key}/run`, {
        method: "POST",
        body: JSON.stringify({ create_draft_po: createDraftPo }),
      });
      setOutput(res);
      refetch();
    } catch (err: any) {
      setError(err.message || "Agent execution failed");
    } finally {
      setRunningKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Specialized AI Workflow Agents"
        subtitle="Tool-using domain agents with RBAC permission verification and human-in-the-loop approval gates"
      />

      <StatusBanner type="error" message={error} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((ag: any) => (
          <Card key={ag.id} className="flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl border border-[#918574]/30 bg-[#918574]/18 p-2 text-[#524639] dark:text-[#e0d9d3]">
                    <Bot className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold">{ag.name}</h3>
                </div>
                <Badge tone="success">Active</Badge>
              </div>
              <p className="mt-2.5 text-xs text-[#524639]/80 dark:text-[#9f958a]">{ag.description}</p>

              <div className="mt-3">
                <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Wrench className="h-3 w-3" /> Registered Tools
                </p>
                <div className="flex flex-wrap gap-1">
                  {ag.allowed_tools.map((t: string) => (
                    <Badge key={t} tone="neutral">
                      {t}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              {ag.last_summary && <p className="text-[11px] text-slate-500">Last run: {ag.last_summary}</p>}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => runAgent(ag.agent_key, false)}
                  disabled={runningKey === ag.agent_key}
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningKey === ag.agent_key ? "Running..." : "Execute Agent"}
                </Button>
                {ag.agent_key === "procurement" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => runAgent("procurement", true)}
                    disabled={runningKey === ag.agent_key}
                  >
                    Draft Approval-Gated POs
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {output && (
        <Card className="space-y-3 border-[#524639]/40">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Agent Execution Output — {output.agent_name}</h3>
            {output.human_approval_required && (
              <Badge tone="warning">
                <ShieldCheck className="mr-1 h-3 w-3" /> Human Approval Required
              </Badge>
            )}
          </div>
          <p className="text-xs text-[#524639]/80 dark:text-[#9f958a]">{output.summary}</p>
          <pre className="max-h-72 overflow-auto rounded-xl border border-[#9f958a]/25 bg-[#171614] p-4 text-[11px] text-[#e0d9d3]">
            {JSON.stringify(output.tool_results, null, 2)}
          </pre>
        </Card>
      )}
    </div>
  );
}
