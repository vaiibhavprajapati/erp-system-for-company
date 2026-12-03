import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Sparkles, ShieldCheck, ArrowRight, Building2, Users } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button, Card, Input, Select, StatusBanner } from "@/components/ui/primitives";

type AuthMode = "login" | "register" | "invite" | "reset";

export function LoginPage() {
  const { login, registerAccount, acceptInvite } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState<AuthMode>("login");
  const [workspaceMode, setWorkspaceMode] = useState<"create" | "join">("create");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [industry, setIndustry] = useState("Technology");
  const [currency, setCurrency] = useState("USD");
  const [planCode, setPlanCode] = useState("growth");
  const [joinCode, setJoinCode] = useState("");

  const [inviteToken, setInviteToken] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const inv = searchParams.get("invite");
    if (inv) {
      setMode("invite");
      setInviteToken(inv);
    }
    const jc = searchParams.get("join");
    if (jc) {
      setMode("register");
      setWorkspaceMode("join");
      setJoinCode(jc);
    }
  }, [searchParams]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError("");
    setSuccessMsg("");
  };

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
        await registerAccount({
          full_name: fullName,
          email,
          password,
          workspace_mode: workspaceMode,
          company_name: companyName,
          industry,
          currency,
          plan_code: planCode,
          join_code: joinCode,
        });
        navigate("/");
      } else if (mode === "invite") {
        await acceptInvite({
          token: inviteToken,
          password,
          full_name: fullName || undefined,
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
            <Sparkles className="h-3.5 w-3.5 text-[#9f958a]" /> Private Multi-Tenant Workspace • Live Database Persistence
          </div>
          <h1 className="font-editorial text-5xl font-bold leading-tight text-[#f3eee9]">
            Your Workspace, Only Your Data.
          </h1>
          <p className="text-sm leading-relaxed text-[#e0d9d3]/80">
            Create an account to launch a private workspace or join your organization using an invite or join code. Every metric, chart, and AI insight starts empty until you enter your own records.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 text-xs text-[#e0d9d3]">
            <div className="rounded-2xl border border-[#e0d9d3]/20 bg-white/10 p-4 backdrop-blur-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]">
              <ShieldCheck className="mb-2 h-5 w-5 text-[#A9D5B8]" />
              <p className="font-semibold text-white">Strict Tenant Isolation</p>
              <p className="mt-1 text-[#9f958a]">Every account and organization is strictly isolated in the database.</p>
            </div>
            <div className="rounded-2xl border border-[#e0d9d3]/20 bg-white/10 p-4 backdrop-blur-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]">
              <Sparkles className="mb-2 h-5 w-5 text-[#e0d9d3]" />
              <p className="font-semibold text-white">100% User-Supplied Data</p>
              <p className="mt-1 text-[#9f958a]">Zero pre-filled sample data. Reports and AI work strictly from what you input.</p>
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
              type="button"
              onClick={() => switchMode("login")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => switchMode("invite")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "invite"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Invite
            </button>
            <button
              type="button"
              onClick={() => switchMode("reset")}
              className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                mode === "reset"
                  ? "liquid-glass-btn liquid-glass-btn-primary"
                  : "text-[#524639] hover:text-[#171614] dark:text-[#9f958a]"
              }`}
            >
              Reset
            </button>
          </div>

          <Card className="p-7">
            <h2 className="font-editorial text-3xl font-bold">
              {mode === "login"
                ? "Sign in to your account"
                : mode === "register"
                  ? "Create your account"
                  : mode === "invite"
                    ? "Accept Team Invitation"
                    : "Reset Password"}
            </h2>
            <p className="mb-5 mt-1 text-xs text-[#524639]/80 dark:text-[#9f958a]">
              {mode === "login"
                ? "Enter your email and password to access your workspace"
                : mode === "register"
                  ? "Start a fresh workspace or join an existing team with a join code"
                  : mode === "invite"
                    ? "Enter your invitation token and set a password to join your team"
                    : "Request a reset token and update your account password"}
            </p>

            <StatusBanner type="error" message={error} />
            <StatusBanner type="success" message={successMsg} />

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "register" && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setWorkspaceMode("create")}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        workspaceMode === "create"
                          ? "border-[#524639] bg-[#524639]/12 text-[#171614] dark:border-[#e0d9d3]/40 dark:bg-[#524639]/40 dark:text-[#e0d9d3]"
                          : "border-[#9f958a]/30 text-[#524639] dark:text-[#9f958a]"
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5" /> New Workspace
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceMode("join")}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        workspaceMode === "join"
                          ? "border-[#524639] bg-[#524639]/12 text-[#171614] dark:border-[#e0d9d3]/40 dark:bg-[#524639]/40 dark:text-[#e0d9d3]"
                          : "border-[#9f958a]/30 text-[#524639] dark:text-[#9f958a]"
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" /> Join Team
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">Your Full Name</label>
                    <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Morgan" />
                  </div>

                  {workspaceMode === "create" ? (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Workspace / Company Name</label>
                        <Input
                          required
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Your Company or Team Name"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium">Industry</label>
                          <Select value={industry} onChange={(e) => setIndustry(e.target.value)}>
                            <option>Technology</option>
                            <option>Manufacturing</option>
                            <option>Consulting</option>
                            <option>Retail & Commerce</option>
                            <option>Finance & Legal</option>
                            <option>Healthcare</option>
                            <option>Other</option>
                          </Select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium">Currency</label>
                          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="GBP">GBP (£)</option>
                            <option value="INR">INR (₹)</option>
                          </Select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium">Plan</label>
                          <Select value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
                            <option value="starter">Starter</option>
                            <option value="growth">Growth</option>
                            <option value="enterprise">Enterprise</option>
                          </Select>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="mb-1 block text-xs font-medium">Workspace Join Code</label>
                      <Input
                        required
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value)}
                        placeholder="e.g. NX-A1B2C3"
                      />
                      <p className="mt-1 text-[11px] text-[#918574]">Ask your workspace owner/admin for the join code in Access Control.</p>
                    </div>
                  )}
                </>
              )}

              {mode === "invite" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Invitation Token</label>
                    <Input
                      required
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Paste invitation token..."
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Confirm Full Name (optional)</label>
                    <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Leave blank to keep invited name" />
                  </div>
                </>
              )}

              {mode !== "invite" && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Email Address</label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                  />
                </div>
              )}

              {mode !== "reset" && (
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    {mode === "register" || mode === "invite" ? "Create Password (min 8 characters)" : "Password"}
                  </label>
                  <Input
                    type="password"
                    required
                    minLength={mode === "login" ? 1 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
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
                    <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                  </div>
                </>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting
                  ? "Processing..."
                  : mode === "login"
                    ? "Sign In"
                    : mode === "register"
                      ? workspaceMode === "join"
                        ? "Create Account & Join Team"
                        : "Create Account & Launch Workspace"
                      : mode === "invite"
                        ? "Activate Account & Sign In"
                        : resetToken
                          ? "Confirm Password Reset"
                          : "Request Reset Token"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
