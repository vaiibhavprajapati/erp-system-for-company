import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Database, Send, Sparkles } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest } from "@/lib/api";
import { Badge, Button, Card, Input, PageHeader } from "@/components/ui/primitives";

const SAMPLE_PROMPTS = [
  "Show me this month's company expenses.",
  "Which employees have pending leave requests?",
  "Which projects are delayed?",
  "Show departments with the highest expenses.",
  "Which invoices are overdue?",
  "How much inventory do we currently have?",
  "What is our remote work policy?",
];

export function CopilotPage() {
  const [question, setQuestion] = useState("");
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [asking, setAsking] = useState(false);

  const { data: conversations = [], refetch: refetchConvs } = useQuery({
    queryKey: ["copilot-convs"],
    queryFn: () => apiRequest("/ai/copilot/conversations"),
  });

  const loadConversation = async (id: number) => {
    setConversationId(id);
    const msgs = await apiRequest(`/ai/copilot/conversations/${id}/messages`);
    setMessages(msgs);
  };

  const sendQuestion = async (text?: string) => {
    const q = (text ?? question).trim();
    if (!q || asking) return;
    setAsking(true);
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    if (!text) setQuestion("");
    try {
      const res = await apiRequest("/ai/copilot/ask", {
        method: "POST",
        body: JSON.stringify({ question: q, conversation_id: conversationId }),
      });
      setConversationId(res.conversation_id);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          citations: res.citations,
          chart_data: res.chart_data,
          follow_ups: res.follow_ups,
          provider: res.provider,
        },
      ]);
      refetchConvs();
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI Business Copilot"
        subtitle="Permission-aware, database-grounded assistant with verified citations and live charts"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setConversationId(null);
              setMessages([]);
            }}
          >
            New Conversation
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
        {/* Conversation History */}
        <Card className="lg:col-span-1 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#918574]">History</p>
          <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
            {conversations.length === 0 ? (
              <p className="text-xs text-[#9f958a]">No previous sessions yet.</p>
            ) : (
              conversations.map((c: any) => (
                <button
                  key={c.id}
                  onClick={() => loadConversation(c.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                    conversationId === c.id
                      ? "liquid-glass-btn liquid-glass-btn-primary font-semibold"
                      : "hover:bg-white/40 dark:hover:bg-white/10"
                  }`}
                >
                  <p className="truncate">{c.title}</p>
                </button>
              ))
            )}
          </div>
        </Card>

        {/* Chat Workspace */}
        <Card className="lg:col-span-3 flex min-h-[540px] flex-col justify-between">
          <div className="space-y-4 overflow-y-auto pr-1 max-h-[460px]">
            {messages.length === 0 ? (
              <div className="py-8 text-center">
                <Sparkles className="mx-auto mb-3 h-8 w-8 text-[#918574]" />
                <h3 className="font-editorial text-xl font-bold">Ask anything about your authorized company data</h3>
                <p className="mt-1 text-xs text-[#524639]/80 dark:text-[#9f958a]">
                  Every figure is queried directly from PostgreSQL/ERP records and company documents.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SAMPLE_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => sendQuestion(p)}
                      className="liquid-glass-btn liquid-glass-btn-outline rounded-full px-3.5 py-1.5 text-xs font-medium"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed backdrop-blur-md ${
                      m.role === "user"
                        ? "border border-[#e0d9d3]/30 bg-gradient-to-br from-[#524639] to-[#171614] text-[#f6f2ee] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)]"
                        : "border border-white/60 bg-white/55 text-[#171614] shadow-sm dark:border-[#9f958a]/25 dark:bg-black/30 dark:text-[#e0d9d3]"
                    }`}
                  >
                    <p className="whitespace-pre-line">{m.content}</p>

                    {m.chart_data && (
                      <div className="mt-3 rounded-xl border border-[#9f958a]/30 bg-white/75 p-3 dark:border-[#9f958a]/20 dark:bg-[#171614]/80">
                        <p className="mb-2 text-[11px] font-semibold text-[#171614] dark:text-[#e0d9d3]">{m.chart_data.title}</p>
                        <div className="h-44 w-full min-w-[260px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={m.chart_data.data}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(145,133,116,0.28)" />
                              <XAxis dataKey={m.chart_data.xKey} tick={{ fontSize: 10, fill: "#524639" }} />
                              <YAxis tick={{ fontSize: 10, fill: "#524639" }} />
                              <Tooltip />
                              <Bar dataKey={m.chart_data.yKey} fill="#524639" radius={[6, 6, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <Database className="h-3 w-3 text-[#918574]" />
                        {m.citations.map((c: any, ci: number) => (
                          <Badge key={ci} tone="accent">
                            {c.source} {c.section ? `§${c.section}` : ""}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {m.follow_ups && m.follow_ups.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {m.follow_ups.map((f: string) => (
                          <button
                            key={f}
                            onClick={() => sendQuestion(f)}
                            className="liquid-glass-btn liquid-glass-btn-outline rounded-full px-3 py-1 text-[11px] font-medium"
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion();
            }}
            className="mt-4 flex gap-2 border-t border-[#9f958a]/25 pt-3"
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about expenses, leave requests, delayed projects, inventory, or policies..."
            />
            <Button type="submit" disabled={asking}>
              <Send className="h-4 w-4" />
              {asking ? "Querying..." : "Send"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
