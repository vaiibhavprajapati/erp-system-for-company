import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Check, Copy, CreditCard, RefreshCw, Shield, UserPlus } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, Input, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

export function RBACAdminPage() {
  const { hasPermission, user: currentUser } = useAuth();
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [invEmail, setInvEmail] = useState("");
  const [invName, setInvName] = useState("");
  const [invRole, setInvRole] = useState("employee");
  const [invPass, setInvPass] = useState("");
  const [lastInviteLink, setLastInviteLink] = useState("");
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: roles = [], refetch: refetchRoles } = useQuery({ queryKey: ["rbac-roles"], queryFn: () => apiRequest("/rbac/roles") });
  const { data: allPerms = [] } = useQuery({ queryKey: ["rbac-perms"], queryFn: () => apiRequest("/rbac/permissions") });
  const { data: users = [], refetch: refetchUsers } = useQuery({ queryKey: ["rbac-users"], queryFn: () => apiRequest("/rbac/users") });
  const { data: wsCode, refetch: refetchCode } = useQuery({
    queryKey: ["workspace-code"],
    queryFn: () => apiRequest("/auth/workspace-code"),
    enabled: hasPermission("users:read"),
  });

  const activeRole = roles.find((r: any) => r.id === selectedRoleId) || roles[0];

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setBanner(`${label} copied to clipboard.`);
  };

  const regenerateCode = async () => {
    setErr("");
    try {
      await apiRequest("/auth/workspace-code/regenerate", { method: "POST" });
      refetchCode();
      setBanner("Workspace join code regenerated.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const togglePerm = async (permCode: string) => {
    if (!activeRole || !hasPermission("rbac:write")) return;
    const exists = activeRole.permissions.includes(permCode);
    const next = exists
      ? activeRole.permissions.filter((p: string) => p !== permCode)
      : [...activeRole.permissions, permCode];
    await apiRequest(`/rbac/roles/${activeRole.id}/permissions`, {
      method: "PUT",
      body: JSON.stringify({ permission_codes: next }),
    });
    setBanner(`Updated permissions for ${activeRole.display_name}`);
    refetchRoles();
  };

  const inviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBanner("");
    setLastInviteLink("");
    try {
      const res = await apiRequest("/auth/invite", {
        method: "POST",
        body: JSON.stringify({
          email: invEmail,
          full_name: invName,
          role_name: invRole,
          password: invPass.trim() ? invPass.trim() : undefined,
        }),
      });
      setInvEmail("");
      setInvName("");
      setInvPass("");
      const fullLink = `${window.location.origin}${res.invite_path}`;
      setLastInviteLink(fullLink);
      setBanner(`User invited to workspace. Share the invite link below so they can set their password and sign in.`);
      refetchUsers();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const updateUserRole = async (userId: number, roleId: number, isActive?: boolean) => {
    setErr("");
    try {
      await apiRequest(`/rbac/users/${userId}/role`, {
        method: "PUT",
        body: JSON.stringify({ role_id: roleId, is_active: isActive }),
      });
      setBanner("User access updated.");
      refetchUsers();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Access Control & User Management" subtitle="Team invitations, workspace join code, RBAC roles, and permissions" />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {/* Team Join Code Card */}
      {wsCode && (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#918574]">Workspace Team Join Code</p>
            <p className="mt-1 text-xs text-[#524639]/80 dark:text-[#9f958a]">
              Share this code with teammates so they can create their own account on the Sign Up screen and join <strong>{wsCode.company_name}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-xl border border-[#524639]/30 bg-white/60 px-3.5 py-2 font-mono text-sm font-bold tracking-wider dark:bg-black/30">
              {wsCode.join_code}
            </span>
            <Button size="sm" variant="outline" onClick={() => copyText(wsCode.join_code, "Join code")}>
              <Copy className="h-3.5 w-3.5" /> Copy Code
            </Button>
            <Button size="sm" variant="outline" onClick={() => copyText(`${window.location.origin}/login?join=${wsCode.join_code}`, "Join link")}>
              <Copy className="h-3.5 w-3.5" /> Copy Link
            </Button>
            {hasPermission("users:write") && (
              <Button size="sm" variant="ghost" onClick={regenerateCode}>
                <RefreshCw className="h-3.5 w-3.5" /> Rotate
              </Button>
            )}
          </div>
        </Card>
      )}

      {hasPermission("users:write") && (
        <Card className="space-y-3">
          <h3 className="text-sm font-bold">Invite User Directly by Email</h3>
          <form onSubmit={inviteUser} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <Input required placeholder="Full name" value={invName} onChange={(e) => setInvName(e.target.value)} />
            <Input required type="email" placeholder="Work email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} />
            <Select value={invRole} onChange={(e) => setInvRole(e.target.value)}>
              {roles.map((r: any) => (
                <option key={r.id} value={r.name}>{r.display_name}</option>
              ))}
            </Select>
            <Input type="password" minLength={8} placeholder="Optional password (or invite link)" value={invPass} onChange={(e) => setInvPass(e.target.value)} />
            <Button type="submit"><UserPlus className="h-4 w-4" /> Send Invitation</Button>
          </form>

          {lastInviteLink && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3F6A4F]/35 bg-[#3F6A4F]/10 p-3 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[#2F573E] dark:text-[#A9D5B8]">One-Click Activation Invite Link</p>
                <p className="truncate font-mono text-[11px]">{lastInviteLink}</p>
              </div>
              <Button size="sm" variant="success" onClick={() => copyText(lastInviteLink, "Invite link")}>
                <Copy className="h-3.5 w-3.5" /> Copy Invite Link
              </Button>
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Company Roles</h3>
          <div className="space-y-1.5">
            {roles.map((r: any) => (
              <button
                key={r.id}
                onClick={() => setSelectedRoleId(r.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs transition ${
                  activeRole?.id === r.id ? "liquid-glass-btn liquid-glass-btn-primary" : "hover:bg-white/40 dark:hover:bg-white/10"
                }`}
              >
                <span className="font-semibold">{r.display_name}</span>
                <span className="text-[11px] opacity-80">{r.permissions.length} perms</span>
              </button>
            ))}
          </div>
        </Card>

        {activeRole && (
          <Card className="lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#524639] dark:text-[#e0d9d3]" />
                <h3 className="text-sm font-bold">Permissions — {activeRole.display_name}</h3>
              </div>
              <span className="text-xs text-[#918574]">Click to toggle</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
              {allPerms
                .filter((p: any) => p.code !== "platform:manage")
                .map((p: any) => {
                  const enabled = activeRole.permissions.includes(p.code);
                  return (
                    <button
                      key={p.id}
                      onClick={() => togglePerm(p.code)}
                      disabled={!hasPermission("rbac:write")}
                      className={`liquid-glass-btn flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs ${
                        enabled
                          ? "liquid-glass-btn-secondary font-medium"
                          : "liquid-glass-btn-outline opacity-75"
                      }`}
                    >
                      <span>{p.code}</span>
                      {enabled && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
            </div>
          </Card>
        )}
      </div>

      <Card>
        <h3 className="mb-3 text-sm font-bold">Workspace Users ({users.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
              <tr><th className="py-2">Name</th><th className="py-2">Email</th><th className="py-2">Role</th><th className="py-2">Verified</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u: any) => (
                <tr key={u.id}>
                  <td className="py-2.5 font-semibold">{u.full_name}</td>
                  <td className="py-2.5">{u.email}</td>
                  <td className="py-2.5">
                    {hasPermission("rbac:write") && u.id !== currentUser?.id ? (
                      <Select
                        className="w-44 py-1 text-xs"
                        value={u.role_id}
                        onChange={(e) => updateUserRole(u.id, Number(e.target.value), u.is_active)}
                      >
                        {roles.map((r: any) => (
                          <option key={r.id} value={r.id}>{r.display_name}</option>
                        ))}
                      </Select>
                    ) : (
                      <Badge tone="primary">{u.role_display_name}</Badge>
                    )}
                  </td>
                  <td className="py-2.5">{u.is_email_verified ? "Yes" : "Pending"}</td>
                  <td className="py-2.5"><Badge tone={u.is_active ? "success" : "danger"}>{u.is_active ? "Active" : "Disabled"}</Badge></td>
                  <td className="py-2.5">
                    {hasPermission("rbac:write") && u.id !== currentUser?.id && (
                      <Button
                        size="sm"
                        variant={u.is_active ? "outline" : "success"}
                        onClick={() => updateUserRole(u.id, u.role_id, !u.is_active)}
                      >
                        {u.is_active ? "Disable" : "Enable"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function BillingPage() {
  const { hasPermission } = useAuth();
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [banner, setBanner] = useState("");

  const { data: plans = [] } = useQuery({ queryKey: ["saas-plans"], queryFn: () => apiRequest("/saas/plans") });
  const { data: subData, refetch } = useQuery({ queryKey: ["saas-sub"], queryFn: () => apiRequest("/saas/subscription") });

  const switchPlan = async (planCode: string) => {
    const res = await apiRequest("/saas/subscription/change", {
      method: "POST",
      body: JSON.stringify({ plan_code: planCode, billing_cycle: cycle }),
    });
    setBanner(res.message);
    refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="SaaS Subscription & Usage Analytics"
        subtitle="Manage billing cycles, seat & AI quotas, plan upgrades/downgrades, and invoices"
        actions={
          <div className="liquid-glass-card flex rounded-full p-1">
            <button onClick={() => setCycle("monthly")} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${cycle === "monthly" ? "liquid-glass-btn liquid-glass-btn-primary" : ""}`}>Monthly</button>
            <button onClick={() => setCycle("annual")} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${cycle === "annual" ? "liquid-glass-btn liquid-glass-btn-primary" : ""}`}>Annual (Save 17%)</button>
          </div>
        }
      />
      <StatusBanner type="success" message={banner} />

      {subData && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Card>
            <p className="text-xs text-[#918574]">Current Plan</p>
            <p className="mt-1 text-xl font-bold">{subData.subscription.plan_name}</p>
            <Badge tone="accent">{subData.subscription.status}</Badge>
          </Card>
          <Card>
            <p className="text-xs text-[#918574]">Active Users</p>
            <p className="mt-1 text-xl font-bold">{subData.usage.active_users} / {subData.subscription.limits.max_users}</p>
          </Card>
          <Card>
            <p className="text-xs text-[#918574]">Storage Used</p>
            <p className="mt-1 text-xl font-bold">{subData.usage.storage_used_mb} / {subData.subscription.limits.max_storage_mb} MB</p>
          </Card>
          <Card>
            <p className="text-xs text-[#918574]">AI Queries ({subData.usage.period_month})</p>
            <p className="mt-1 text-xl font-bold text-[#524639] dark:text-[#e0d9d3]">{subData.usage.ai_queries_count} / {subData.subscription.limits.max_ai_queries_monthly}</p>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {plans.map((p: any) => {
          const isCurrent = subData?.subscription.plan_code === p.code;
          const price = cycle === "annual" ? p.annual_price : p.monthly_price;
          return (
            <Card key={p.id} className={`flex flex-col justify-between ${isCurrent ? "ring-2 ring-[#524639] dark:ring-[#e0d9d3]" : ""}`}>
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">{p.name}</h3>
                  {isCurrent && <Badge tone="primary">Current</Badge>}
                </div>
                <p className="mt-1 text-xs text-[#64748B]">{p.description}</p>
                <p className="mt-4 text-3xl font-bold">
                  ${price} <span className="text-xs font-normal text-[#64748B]">/{cycle === "annual" ? "yr" : "mo"}</span>
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#64748B]">
                  <li>• Up to {p.max_users} active users</li>
                  <li>• {Math.round(p.max_storage_mb / 1024)} GB encrypted storage</li>
                  <li>• {p.max_ai_queries_monthly.toLocaleString()} AI queries/month</li>
                </ul>
              </div>
              {hasPermission("billing:write") && (
                <Button className="mt-5 w-full" variant={isCurrent ? "outline" : "primary"} onClick={() => switchPlan(p.code)}>
                  <CreditCard className="h-4 w-4" /> {isCurrent ? "Renew / Switch Cycle" : `Select ${p.name}`}
                </Button>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function SuperAdminPage() {
  const { switchCompany } = useAuth();
  const { data: tenants = [] } = useQuery({ queryKey: ["sa-tenants"], queryFn: () => apiRequest("/saas/super-admin/tenants") });

  return (
    <div className="space-y-6">
      <PageHeader title="Platform Super Admin — Tenant Directory" subtitle="Multi-tenant SaaS fleet overview, subscriptions, and workspace inspection" />
      <Card>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
            <tr><th className="py-2">Company</th><th className="py-2">Industry</th><th className="py-2">Plan</th><th className="py-2">Users</th><th className="py-2">AI Queries</th><th className="py-2">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {tenants.map((t: any) => (
              <tr key={t.id}>
                <td className="py-3 font-semibold flex items-center gap-2"><Building2 className="h-4 w-4 text-[#524639] dark:text-[#e0d9d3]" /> {t.name}</td>
                <td className="py-3">{t.industry}</td>
                <td className="py-3"><Badge tone="accent">{t.plan_name} ({t.subscription_status})</Badge></td>
                <td className="py-3">{t.user_count}</td>
                <td className="py-3">{t.ai_queries_count}</td>
                <td className="py-3"><Button size="sm" variant="outline" onClick={() => switchCompany(t.id)}>Enter Workspace</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
