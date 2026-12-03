import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FileSearch, RefreshCw, ShieldAlert } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, EmptyState, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

export function PolicyIntelligencePage() {
  const { hasPermission } = useAuth();
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<any | null>(null);
  const [notes, setNotes] = useState("");
  const [banner, setBanner] = useState("");
  const [running, setRunning] = useState(false);

  const { data: findings = [], refetch } = useQuery({
    queryKey: ["policy-findings", severityFilter, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (severityFilter) params.set("severity", severityFilter);
      if (statusFilter) params.set("review_status", statusFilter);
      return apiRequest(`/ai/policy/findings?${params.toString()}`);
    },
  });

  const runAnalysis = async () => {
    setRunning(true);
    setBanner("");
    try {
      const res = await apiRequest("/ai/policy/analyze", { method: "POST", body: JSON.stringify({}) });
      setBanner(`Policy Intelligence scan complete: ${res.findings_detected} finding(s) evaluated. Existing human reviews preserved.`);
      refetch();
    } finally {
      setRunning(false);
    }
  };

  const submitReview = async (findingId: number, decision: string) => {
    await apiRequest(`/ai/policy/findings/${findingId}/review`, {
      method: "POST",
      body: JSON.stringify({ decision, notes }),
    });
    setBanner(`Finding #${findingId} marked as ${decision}. Policies are never auto-modified.`);
    setNotes("");
    refetch();
    setSelected(null);
  };

  const activeFinding = selected || findings[0] || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Policy Intelligence & Contradiction Engine"
        subtitle="Cross-document clause extraction, semantic indexing, conflict analysis, and human-in-the-loop governance"
        actions={
          hasPermission("ai:policy_analyze") && (
            <Button onClick={runAnalysis} disabled={running}>
              <RefreshCw className={`h-4 w-4 ${running ? "animate-spin" : ""}`} />
              {running ? "Analyzing Clauses..." : "Run Policy Analysis"}
            </Button>
          )
        }
      />

      <StatusBanner type="success" message={banner} />

      <div className="flex flex-wrap items-center gap-3">
        <Select className="w-44" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
          <option value="">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </Select>
        <Select className="w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Review States</option>
          <option value="open">Open</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </Select>
      </div>

      {findings.length === 0 ? (
        <EmptyState
          title="No policy contradictions detected"
          description="Upload HR policies, contracts, or rulebooks in Document Management and click Run Policy Analysis."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Findings List */}
          <div className="space-y-2.5 lg:col-span-2 max-h-[620px] overflow-y-auto pr-1">
            {findings.map((f: any) => (
              <button
                key={f.id}
                onClick={() => setSelected(f)}
                className={`w-full rounded-2xl border p-4 text-left backdrop-blur-md transition ${
                  activeFinding?.id === f.id
                    ? "border-[#524639] bg-white/65 shadow-md dark:border-[#e0d9d3]/45 dark:bg-[#524639]/40"
                    : "border-white/50 bg-white/35 hover:bg-white/55 dark:border-[#9f958a]/20 dark:bg-black/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={f.severity === "critical" ? "danger" : f.severity === "high" ? "warning" : "primary"}>
                    {f.severity.toUpperCase()} • {f.finding_type.replace(/_/g, " ")}
                  </Badge>
                  <Badge tone={f.review_status === "resolved" ? "success" : f.review_status === "open" ? "danger" : "neutral"}>
                    {f.review_status}
                  </Badge>
                </div>
                <p className="mt-2 text-xs font-semibold text-[#171614] dark:text-[#e0d9d3]">
                  {f.document_name} (§{f.section_number})
                  {f.related_document_name ? ` vs ${f.related_document_name} (§${f.related_section_number})` : ""}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] text-[#524639]/75 dark:text-[#9f958a]">{f.conflict_explanation}</p>
              </button>
            ))}
          </div>

          {/* Interactive Document Comparison Panel */}
          {activeFinding && (
            <Card className="lg:col-span-3 space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#9f958a]/25 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-5 w-5 text-[#9E3B33]" />
                    <h3 className="font-editorial text-xl font-bold capitalize">
                      {activeFinding.finding_type.replace(/_/g, " ")}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-[#524639]/75 dark:text-[#9f958a]">
                    Confidence Score: <span className="font-semibold text-[#171614] dark:text-[#e0d9d3]">{Math.round(activeFinding.confidence_score * 100)}%</span>
                  </p>
                </div>
                <Badge tone="accent">Status: {activeFinding.review_status}</Badge>
              </div>

              {/* Side-by-Side Clauses */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#B07A3A]/35 bg-[#B07A3A]/10 p-3.5 backdrop-blur-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A5B22] dark:text-[#E9C38C]">
                    Original Clause — {activeFinding.document_name} (§{activeFinding.section_number})
                  </p>
                  <p className="mt-2 text-xs leading-relaxed">{activeFinding.original_clause}</p>
                </div>
                <div className="rounded-xl border border-[#9E3B33]/35 bg-[#9E3B33]/10 p-3.5 backdrop-blur-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B2E27] dark:text-[#F2ABA4]">
                    Conflicting Clause — {activeFinding.related_document_name || activeFinding.document_name}{" "}
                    {activeFinding.related_section_number ? `(§${activeFinding.related_section_number})` : ""}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed">{activeFinding.conflicting_clause}</p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <p className="font-semibold text-[#171614] dark:text-[#e0d9d3]">Conflict Explanation</p>
                  <p className="mt-1 text-[#524639]/80 dark:text-[#9f958a]">{activeFinding.conflict_explanation}</p>
                </div>
                <div>
                  <p className="font-semibold text-[#171614] dark:text-[#e0d9d3]">Business Impact</p>
                  <p className="mt-1 text-[#524639]/80 dark:text-[#9f958a]">{activeFinding.business_impact}</p>
                </div>
                <div className="rounded-xl border border-[#918574]/40 bg-[#918574]/15 p-3 backdrop-blur-sm">
                  <p className="font-semibold text-[#524639] dark:text-[#e0d9d3]">Suggested Resolution (Human Review Required)</p>
                  <p className="mt-1 text-[#171614]/85 dark:text-[#e0d9d3]/85">{activeFinding.suggested_resolution}</p>
                </div>
              </div>

              {hasPermission("ai:policy_review") && (
                <div className="border-t border-[#9f958a]/25 pt-4">
                  <p className="mb-2 text-xs font-semibold">Record Governance Decision</p>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional compliance review notes..."
                    className="liquid-glass-input mb-3 w-full rounded-xl p-2.5 text-xs focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => submitReview(activeFinding.id, "acknowledged")}>
                      <AlertCircle className="h-3.5 w-3.5" /> Acknowledge
                    </Button>
                    <Button size="sm" variant="success" onClick={() => submitReview(activeFinding.id, "resolved")}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Mark Resolved
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => submitReview(activeFinding.id, "dismissed")}>
                      Dismiss
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
