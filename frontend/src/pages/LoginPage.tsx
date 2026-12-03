import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, ShieldCheck, ArrowRight } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button, Card, Input, Select, StatusBanner } from "@/components/ui/primitives";

export function LoginPage() {
  const { login, registerCompany } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("owner@apexmfg.com");
  const [password, setPassword] = useState("NexoraDemo#2026");
  const [companyName, setCompanyName] = useState("");
  const [industry, setIndustry] = useState("Manufacturing");
  const [ownerName, setOwnerName] = useState("");
  const [planCode, setPlanCode] = useState("growth");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
        navigate("/");
      } else if (mode === "register") {
        await registerCompany({
          company_name: companyName,
          industry,
          owner_name: ownerName,
          owner_email: email,
          password,
          plan_code: planCode,
        });
        navigate("/");
      } else if (!resetToken) {
        const res = await apiRequest("/auth/password-reset/request", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        if (res.reset_token) setResetToken(res.reset_token);
        setSuccessMsg("Reset token issued. Enter your new password below.");
      } else {
        await apiRequest("/auth/password-reset/confirm", {
          method: "POST",
          body: JSON.stringify({ token: resetToken, new_password: newPassword }),
        });
        setSuccessMsg("Password updated. You can now sign in.");
        setMode("login");
        setResetToken("");
        setNewPassword("");
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (em: string, pw = "NexoraDemo#2026") => {
    setMode("login");
    setEmail(em);
    setPassword(pw);
  };

  return (
    <div className="flex min-h-screen bg-[#171614] text-[#e0d9d3]">
      {/* Left Brand Panel */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#171614] via-[#2b241d] to-[#524639] p-12 lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#918574]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-10 h-96 w-96 rounded-full bg-[#9f958a]/20 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#e0d9d3]/35 bg-gradient-to-br from-[#918574] to-[#524639] font-editorial text-xl font-bold text-[#e0d9d3] shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)]">
            N
          </div>
          <div>
            <p className="font-editorial text-xl font-bold tracking-wider text-[#e0d9d3]">NEXORA AI</p>
            <p className="text-xs text-[#9f958a]">AI-Native Enterprise Resource Planning</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#e0d9d3]/25 bg-white/10 px-3.5 py-1.5 text-xs text-[#e0d9d3] backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-[#9f958a]" /> Multi-Tenant SaaS ERP + Predictive BI + Policy Intelligence
          </div>
          <h1 className="font-editorial text-5xl font-bold leading-tight text-[#f3eee9]">
            One Intelligent Command Center for Every Company Operation.
          </h1>
          <p className="text-sm leading-relaxed text-[#e0d9d3]/80">
            Unify HR, Payroll, Finance, Inventory, Procurement, Projects, and Recruitment with database-grounded AI agents, automated policy contradiction detection, and Scikit-learn/XGBoost forecasting.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 text-xs text-[#e0d9d3]">
            <div className="rounded-2xl border border-[#e0d9d3]/20 bg-white/10 p-4 backdrop-blur-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]">
              <ShieldCheck className="mb-2 h-5 w-5 text-[#A9D5B8]" />
              <p className="font-semibold text-white">Strict Tenant Isolation</p>
              <p className="mt-1 text-[#9f958a]">RBAC permissions + PostgreSQL Row-Level Security.</p>
            </div>
            <div className="rounded-2xl border border-[#e0d9d3]/20 bg-white/10 p-4 backdrop-blur-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]">
              <Sparkles className="mb-2 h-5 w-5 text-[#e0d9d3]" />
              <p className="font-semibold text-white">Zero-Hallucination AI</p>
              <p className="mt-1 text-[#9f958a]">Every Copilot answer & insight is backed by live ERP records.</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-[#9f958a]">© 2026 NEXORA AI Enterprise Platform</p>
      </div>

      {/* Right Auth Card */}
      <div className="earthy-canvas relative flex w-full items-center justify-center overflow-hidden p-6 text-[#171614] dark:text-[#e0d9d3] lg:w-1/2">
        <div className="pointer-events-none absolute right-10 top-12 h-64 w-64 rounded-full bg-[#918574]/30 blur-3xl" />
        <div className="pointer-events-none absolute bottom-10 left-10 h-72 w-72 rounded-full bg-[#524639]/20 blur-3xl" />

        <div className="relative z-10 w-full max-w-md space-y-5">
          <div className="liquid-glass-card flex rounded-full p-1.5">
            <button
              onClick={() => setMode("login")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => setMode("register")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Register Company
            </button>
            <button
              onClick={() => setMode("reset")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "reset"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Reset Password
            </button>
          </div>

          <Card className="p-7">
            <h2 className="font-editorial text-3xl font-bold">
              {mode === "login" ? "Welcome back" : mode === "register" ? "Create Company Workspace" : "Reset Password"}
            </h2>
            <p className="mb-5 mt-1 text-xs text-[#524639]/80 dark:text-[#9f958a]">
              {mode === "login"
                ? "Sign in to your isolated company workspace"
                : mode === "register"
                  ? "Provision an isolated multi-tenant ERP & AI instance"
                  : "Request a reset token and update your account password"}
            </p>

            <StatusBanner type="error" message={error} />
            <StatusBanner type="success" message={successMsg} />

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "register" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Company Name</label>
                    <Input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Acme Global Industries" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Industry</label>
                      <Select value={industry} onChange={(e) => setIndustry(e.target.value)}>
                        <option>Manufacturing</option>
                        <option>IT & Software</option>
                        <option>Consulting</option>
                        <option>Trading & Distribution</option>
                        <option>Professional Services</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Plan</label>
                      <Select value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
                        <option value="starter">Starter ($99/mo)</option>
                        <option value="growth">Growth ($299/mo)</option>
                        <option value="enterprise">Enterprise ($799/mo)</option>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Owner Full Name</label>
                    <Input required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Jane Doe" />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium">Work Email</label>
                <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>

              {mode !== "reset" && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Password</label>
                  <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
              )}

              {mode === "reset" && resetToken && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Reset Token</label>
                    <Input required value={resetToken} onChange={(e) => setResetToken(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">New Password (min 8 chars)</label>
                    <Input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                  </div>
                </>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting
                  ? "Processing..."
                  : mode === "login"
                    ? "Sign In to Workspace"
                    : mode === "register"
                      ? "Launch Workspace"
                      : resetToken
                        ? "Confirm Password Reset"
                        : "Request Reset Token"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            {mode === "login" && (
              <div className="mt-5 border-t border-[#9f958a]/25 pt-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#918574]">
                  Demo Role Quick-Switch
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <button type="button" onClick={() => quickFill("owner@apexmfg.com")} className="liquid-glass-btn liquid-glass-btn-outline rounded-full px-3 py-1.5 text-left font-medium">
                    Company Owner
                  </button>
                  <button type="button" onClick={() => quickFill("hr@apexmfg.com")} className="liquid-glass-btn liquid-glass-btn-outline rounded-full px-3 py-1.5 text-left font-medium">
                    HR Manager
                  </button>
                  <button type="button" onClick={() => quickFill("finance@apexmfg.com")} className="liquid-glass-btn liquid-glass-btn-outline rounded-full px-3 py-1.5 text-left font-medium">
                    Finance Manager
                  </button>
                  <button type="button" onClick={() => quickFill("employee@apexmfg.com")} className="liquid-glass-btn liquid-glass-btn-outline rounded-full px-3 py-1.5 text-left font-medium">
                    Employee
                  </button>
                  <button type="button" onClick={() => quickFill("superadmin@nexora.ai", "NexoraAdmin#2026")} className="liquid-glass-btn liquid-glass-btn-secondary col-span-2 rounded-full px-3 py-1.5 text-left font-semibold">
                    Platform Super Admin (All Tenants)
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
