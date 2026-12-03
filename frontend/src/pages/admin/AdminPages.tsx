import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Check, CreditCard, Shield, UserPlus } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, Input, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

export function RBACAdminPage() {
  const { hasPermission } = useAuth();
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [invEmail, setInvEmail] = useState("");
  const [invName, setInvName] = useState("");
  const [invRole, setInvRole] = useState("employee");
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: roles = [], refetch: refetchRoles } = useQuery({ queryKey: ["rbac-roles"], queryFn: () => apiRequest("/rbac/roles") });
  const { data: allPerms = [] } = useQuery({ queryKey: ["rbac-perms"], queryFn: () => apiRequest("/rbac/permissions") });
  const { data: users = [], refetch: refetchUsers } = useQuery({ queryKey: ["rbac-users"], queryFn: () => apiRequest("/rbac/users") });

  const activeRole = roles.find((r: any) => r.id === selectedRoleId) || roles[0];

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
    try {
      await apiRequest("/auth/invite", {
        method: "POST",
        body: JSON.stringify({ email: invEmail, full_name: invName, role_name: invRole }),
      });
      setInvEmail("");
      setInvName("");
      setBanner("User invited and assigned to tenant workspace.");
      refetchUsers();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Access Control & User Management" subtitle="Role-Based & Permission-Based Access Control matrix and user invitations" />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {hasPermission("users:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Invite User to Workspace</h3>
          <form onSubmit={inviteUser} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input required placeholder="Full name" value={invName} onChange={(e) => setInvName(e.target.value)} />
            <Input required type="email" placeholder="Work email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} />
            <Select value={invRole} onChange={(e) => setInvRole(e.target.value)}>
              {roles.map((r: any) => (
                <option key={r.id} value={r.name}>{r.display_name}</option>
              ))}
            </Select>
            <Button type="submit"><UserPlus className="h-4 w-4" /> Send Invitation</Button>
          </form>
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
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
            <tr><th className="py-2">Name</th><th className="py-2">Email</th><th className="py-2">Role</th><th className="py-2">Verified</th><th className="py-2">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((u: any) => (
              <tr key={u.id}>
                <td className="py-2.5 font-semibold">{u.full_name}</td>
                <td className="py-2.5">{u.email}</td>
                <td className="py-2.5"><Badge tone="primary">{u.role_display_name}</Badge></td>
                <td className="py-2.5">{u.is_email_verified ? "Yes" : "Pending"}</td>
                <td className="py-2.5"><Badge tone={u.is_active ? "success" : "danger"}>{u.is_active ? "Active" : "Disabled"}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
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
