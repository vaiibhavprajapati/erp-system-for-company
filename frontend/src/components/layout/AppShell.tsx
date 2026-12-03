import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Building2,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  DollarSign,
  FileSearch,
  FileText,
  FolderKanban,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Sun,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Badge, Button, Input, StatusBanner } from "@/components/ui/primitives";

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  perm?: string;
  superAdminOnly?: boolean;
}

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "AI Intelligence",
    items: [
      { label: "Executive Dashboard", to: "/", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "AI Business Copilot", to: "/ai/copilot", icon: <Sparkles className="h-4 w-4" />, perm: "ai:copilot" },
      { label: "Policy Intelligence", to: "/ai/policy", icon: <FileSearch className="h-4 w-4" />, perm: "documents:read" },
      { label: "AI Workflow Agents", to: "/ai/agents", icon: <Bot className="h-4 w-4" />, perm: "ai:agents" },
      { label: "Predictive Analytics", to: "/ai/predictive", icon: <BarChart3 className="h-4 w-4" />, perm: "ai:predictive" },
      { label: "Proactive Monitoring", to: "/ai/monitoring", icon: <Activity className="h-4 w-4" />, perm: "ai:monitoring" },
      { label: "Workflow Automation", to: "/workflows", icon: <GitBranch className="h-4 w-4" />, perm: "workflows:read" },
    ],
  },
  {
    title: "People & HR",
    items: [
      { label: "Human Resources", to: "/hrm", icon: <Users className="h-4 w-4" />, perm: "hrm:read" },
      { label: "Attendance", to: "/attendance", icon: <CalendarCheck className="h-4 w-4" />, perm: "attendance:read" },
      { label: "Leave Management", to: "/leave", icon: <Briefcase className="h-4 w-4" />, perm: "leave:read" },
      { label: "Payroll", to: "/payroll", icon: <Wallet className="h-4 w-4" />, perm: "payroll:read" },
      { label: "Recruitment", to: "/recruitment", icon: <UserPlus className="h-4 w-4" />, perm: "recruitment:read" },
    ],
  },
  {
    title: "Finance & Operations",
    items: [
      { label: "Finance & Accounting", to: "/finance", icon: <DollarSign className="h-4 w-4" />, perm: "finance:read" },
      { label: "Inventory", to: "/inventory", icon: <Package className="h-4 w-4" />, perm: "inventory:read" },
      { label: "Procurement", to: "/procurement", icon: <ShoppingCart className="h-4 w-4" />, perm: "procurement:read" },
      { label: "Projects & Tasks", to: "/projects", icon: <FolderKanban className="h-4 w-4" />, perm: "projects:read" },
      { label: "Documents", to: "/documents", icon: <FileText className="h-4 w-4" />, perm: "documents:read" },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "RBAC & Users", to: "/admin/rbac", icon: <ShieldCheck className="h-4 w-4" />, perm: "rbac:read" },
      { label: "SaaS Subscription", to: "/admin/billing", icon: <CreditCard className="h-4 w-4" />, perm: "billing:read" },
      { label: "Platform Tenants", to: "/super-admin", icon: <Building2 className="h-4 w-4" />, superAdminOnly: true },
    ],
  },
];

const QUICK_ADD_LINKS = [
  { label: "Record Income / Expense", to: "/finance", perm: "finance:write" },
  { label: "Register Employee", to: "/hrm", perm: "hrm:write" },
  { label: "Create Project / Task", to: "/projects", perm: "projects:write" },
  { label: "Add Inventory SKU", to: "/inventory", perm: "inventory:write" },
  { label: "Create Purchase Order", to: "/procurement", perm: "procurement:write" },
  { label: "Upload Document", to: "/documents", perm: "documents:write" },
  { label: "Invite Team Member", to: "/admin/rbac", perm: "users:write" },
];

export function AppShell() {
  const { user, roleName, company, accessibleCompanies, switchCompany, logout, hasPermission } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");

  const { data: searchHits = [] } = useQuery({
    queryKey: ["global-search", searchQ],
    queryFn: () => apiRequest(`/dashboard/search?q=${encodeURIComponent(searchQ)}`),
    enabled: searchQ.trim().length >= 2 && !!company,
  });

  const { data: notifications = [], refetch: refetchNotifs } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiRequest("/ai/notifications"),
    enabled: !!company,
  });

  const unreadCount = notifications.filter((n: any) => !n.is_read).length;

  const markRead = async (id: number) => {
    await apiRequest(`/ai/notifications/${id}/read`, { method: "POST" });
    refetchNotifs();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    setPwErr("");
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: curPw, new_password: newPw }),
      });
      setCurPw("");
      setNewPw("");
      setPwMsg("Password updated successfully.");
    } catch (err: any) {
      setPwErr(err.message || "Unable to update password");
    }
  };

  const visibleQuickLinks = QUICK_ADD_LINKS.filter((q) => hasPermission(q.perm));

  return (
    <div className="earthy-canvas flex min-h-screen text-[#171614] dark:text-[#e0d9d3]">
      {/* Liquid Glass Sidebar */}
      <aside
        className={`liquid-glass-sidebar fixed inset-y-0 left-0 z-40 flex flex-col text-[#e0d9d3] transition-all duration-200 lg:static ${
          collapsed ? "w-[72px]" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#9f958a]/20 px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e0d9d3]/35 bg-gradient-to-br from-[#918574] to-[#524639] font-editorial text-lg font-bold text-[#e0d9d3] shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)]">
              N
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="font-editorial text-base font-bold tracking-wider text-[#e0d9d3]">NEXORA AI</p>
                <p className="text-[10px] uppercase tracking-widest text-[#9f958a]">Enterprise SaaS</p>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded-lg p-1 text-[#9f958a] hover:bg-white/10 hover:text-[#e0d9d3] lg:block"
            title="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button onClick={() => setMobileOpen(false)} className="rounded-md p-1 text-[#9f958a] lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_SECTIONS.map((sec) => {
            const visibleItems = sec.items.filter((item) => {
              if (item.superAdminOnly) return !!user?.is_super_admin;
              if (item.perm) return hasPermission(item.perm);
              return true;
            });
            if (visibleItems.length === 0) return null;
            return (
              <div key={sec.title}>
                {!collapsed && (
                  <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-[#9f958a]/75">
                    {sec.title}
                  </p>
                )}
                <div className="space-y-1">
                  {visibleItems.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === "/"}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition ${
                          isActive
                            ? "border border-[#e0d9d3]/30 bg-gradient-to-r from-[#918574]/45 to-[#524639]/55 text-[#f7f4f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_4px_12px_rgba(0,0,0,0.25)] backdrop-blur-md"
                            : "text-[#e0d9d3]/75 hover:bg-white/10 hover:text-[#e0d9d3]"
                        }`
                      }
                      title={collapsed ? item.label : undefined}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-[#9f958a]/20 p-3">
          {!collapsed && (
            <button
              onClick={() => setAccountOpen(true)}
              className="mb-2.5 w-full rounded-xl border border-[#9f958a]/20 bg-white/5 px-3 py-2 text-left backdrop-blur-md hover:bg-white/10 transition"
              title="Account settings & password"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold text-[#e0d9d3]">{user?.full_name}</p>
                <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#9f958a]" />
              </div>
              <p className="truncate text-[11px] text-[#9f958a] capitalize">{roleName.replace(/_/g, " ")}</p>
            </button>
          )}
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="liquid-glass-btn flex w-full items-center justify-center gap-2 rounded-full border border-[#9f958a]/30 bg-white/10 px-3 py-2 text-xs font-medium text-[#e0d9d3] hover:bg-[#9E3B33]/40"
          >
            <LogOut className="h-4 w-4" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation */}
        <header className="liquid-glass-header sticky top-0 z-30 flex h-16 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-[#524639] hover:bg-white/40 lg:hidden dark:text-[#e0d9d3]">
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative w-48 sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#918574]" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search employees, projects, SKUs, docs..."
                className="liquid-glass-input w-full rounded-full py-1.5 pl-9 pr-3 text-xs focus:outline-none"
              />
              {searchQ.trim().length >= 2 && searchHits.length > 0 && (
                <div className="liquid-glass-card absolute left-0 right-0 top-10 z-50 rounded-2xl p-2">
                  {searchHits.map((hit: any, idx: number) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setSearchQ("");
                        navigate(hit.route);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-[#918574]/15"
                    >
                      <span className="font-medium">{hit.title}</span>
                      <Badge tone="primary">{hit.type}</Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Quick Add Productivity Menu */}
            {visibleQuickLinks.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => setQuickOpen((o) => !o)}
                  className="liquid-glass-btn liquid-glass-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Quick Add</span>
                </button>
                {quickOpen && (
                  <div className="liquid-glass-card absolute right-0 top-11 z-50 w-56 rounded-2xl p-2">
                    <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#918574]">Jump to Create</p>
                    {visibleQuickLinks.map((q) => (
                      <button
                        key={q.label}
                        onClick={() => {
                          setQuickOpen(false);
                          navigate(q.to);
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[#918574]/15"
                      >
                        <span>{q.label}</span>
                        <Plus className="h-3 w-3 text-[#918574]" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Company Switcher */}
            {accessibleCompanies.length > 1 ? (
              <select
                value={company?.id || ""}
                onChange={(e) => switchCompany(Number(e.target.value))}
                className="liquid-glass-input rounded-full px-3 py-1.5 text-xs font-medium"
              >
                {accessibleCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              company && (
                <div className="liquid-glass-btn-outline hidden items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium sm:flex">
                  <Building2 className="h-3.5 w-3.5 text-[#524639] dark:text-[#e0d9d3]" />
                  <span>{company.name}</span>
                </div>
              )
            )}

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="liquid-glass-btn liquid-glass-btn-outline rounded-full p-2"
              title="Toggle light/dark theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notification Center */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="liquid-glass-btn liquid-glass-btn-outline relative rounded-full p-2"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#9E3B33] text-[10px] font-bold text-white shadow">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="liquid-glass-card absolute right-0 top-12 z-50 w-80 sm:w-96 rounded-2xl p-3">
                  <div className="mb-2 flex items-center justify-between border-b border-[#9f958a]/25 pb-2">
                    <span className="text-xs font-semibold">AI Proactive Notifications</span>
                    <button onClick={() => setNotifOpen(false)} className="text-xs text-[#918574] hover:text-[#524639]">
                      Close
                    </button>
                  </div>
                  <div className="max-h-80 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#9f958a]">No active alerts</p>
                    ) : (
                      notifications.slice(0, 8).map((n: any) => (
                        <div
                          key={n.id}
                          className={`rounded-xl border p-2.5 text-xs ${
                            n.is_read
                              ? "border-[#9f958a]/20 opacity-60"
                              : "border-[#918574]/35 bg-white/35 dark:bg-black/20"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold">{n.title}</span>
                            <Badge tone={n.severity === "critical" ? "danger" : "warning"}>{n.severity}</Badge>
                          </div>
                          <p className="mt-1 text-[11px] text-[#524639]/80 dark:text-[#9f958a]">{n.recommended_action}</p>
                          {!n.is_read && (
                            <button
                              onClick={() => markRead(n.id)}
                              className="mt-1.5 text-[11px] font-semibold text-[#524639] underline dark:text-[#e0d9d3]"
                            >
                              Mark acknowledged
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Account & Security Modal */}
      {accountOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="liquid-glass-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#9f958a]/25 pb-3">
              <div>
                <h3 className="font-editorial text-xl font-bold">Account & Password</h3>
                <p className="text-xs text-[#918574]">{user?.email} • {roleName.replace(/_/g, " ")}</p>
              </div>
              <button onClick={() => setAccountOpen(false)} className="rounded-lg p-1 hover:bg-black/10">
                <X className="h-4 w-4" />
              </button>
            </div>
            <StatusBanner type="success" message={pwMsg} />
            <StatusBanner type="error" message={pwErr} />
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Current Password</label>
                <Input type="password" required value={curPw} onChange={(e) => setCurPw(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">New Password (min 8 chars)</label>
                <Input type="password" required minLength={8} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setAccountOpen(false)}>Close</Button>
                <Button type="submit" size="sm">Update Password</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
