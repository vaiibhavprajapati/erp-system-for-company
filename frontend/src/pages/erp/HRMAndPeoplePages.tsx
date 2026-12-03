import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Download, Edit3, Plus, UserCheck, X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

function exportCsv(filename: string, headers: string[], rows: any[][]) {
  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function HRMPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"directory" | "org" | "orgchart">("directory");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [deptId, setDeptId] = useState("");
  const [desigId, setDesigId] = useState("");
  const [mgrId, setMgrId] = useState("");
  const [createLogin, setCreateLogin] = useState(false);
  const [loginRole, setLoginRole] = useState("employee");
  const [inviteLink, setInviteLink] = useState("");

  // Department & Designation forms
  const [dName, setDName] = useState("");
  const [dCode, setDCode] = useState("");
  const [dDesc, setDDesc] = useState("");
  const [desTitle, setDesTitle] = useState("");
  const [desLevel, setDesLevel] = useState("Mid");
  const [desDept, setDesDept] = useState("");

  // Edit Employee modal
  const [editingEmp, setEditingEmp] = useState<any | null>(null);
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: employees = [], refetch } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });
  const { data: depts = [], refetch: refetchDepts } = useQuery({ queryKey: ["hrm-depts"], queryFn: () => apiRequest("/hrm/departments") });
  const { data: desigs = [], refetch: refetchDesigs } = useQuery({ queryKey: ["hrm-desigs"], queryFn: () => apiRequest("/hrm/designations") });
  const { data: orgChart = [], refetch: refetchOrg } = useQuery({ queryKey: ["hrm-org"], queryFn: () => apiRequest("/hrm/org-chart") });

  const addEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBanner("");
    setInviteLink("");
    try {
      const res = await apiRequest("/hrm/employees", {
        method: "POST",
        body: JSON.stringify({
          first_name: first,
          last_name: last,
          email,
          department_id: deptId ? Number(deptId) : null,
          designation_id: desigId ? Number(desigId) : null,
          manager_id: mgrId ? Number(mgrId) : null,
          status: "onboarding",
          create_user_account: createLogin,
          role_name: loginRole,
        }),
      });
      setFirst("");
      setLast("");
      setEmail("");
      setCreateLogin(false);
      if (res.invite_path) {
        setInviteLink(`${window.location.origin}${res.invite_path}`);
      }
      setBanner(`Employee ${res.employee_code} registered with onboarding checklist.`);
      refetch();
      refetchOrg();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const createDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/hrm/departments", {
        method: "POST",
        body: JSON.stringify({ name: dName, code: dCode.toUpperCase(), description: dDesc || null }),
      });
      setDName("");
      setDCode("");
      setDDesc("");
      setBanner("Department created.");
      refetchDepts();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const createDesig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/hrm/designations", {
        method: "POST",
        body: JSON.stringify({ title: desTitle, level: desLevel, department_id: desDept ? Number(desDept) : null }),
      });
      setDesTitle("");
      setBanner("Job designation created.");
      refetchDesigs();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const saveEmployeeUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setErr("");
    try {
      await apiRequest(`/hrm/employees/${editingEmp.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: editingEmp.status,
          documents_complete: editingEmp.documents_complete,
          department_id: editingEmp.department_id ? Number(editingEmp.department_id) : null,
          designation_id: editingEmp.designation_id ? Number(editingEmp.designation_id) : null,
          manager_id: editingEmp.manager_id ? Number(editingEmp.manager_id) : null,
          onboarding_checklist: editingEmp.onboarding_checklist,
        }),
      });
      setEditingEmp(null);
      setBanner("Employee record updated.");
      refetch();
      refetchOrg();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const renderNode = (node: any, depth = 0) => (
    <div key={node.id} style={{ marginLeft: depth * 20 }} className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
      <div className="flex items-center justify-between">
        <div>
          <span className="font-bold">{node.name}</span>{" "}
          <span className="text-[#64748B]">({node.employee_code})</span>
          <p className="text-[11px] text-[#64748B]">{node.title} • {node.department}</p>
        </div>
        <Badge tone={node.status === "active" ? "success" : "warning"}>{node.status}</Badge>
      </div>
      {node.reports?.map((r: any) => renderNode(r, depth + 1))}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Human Resource Management"
        subtitle="Employee lifecycle, departments, designations, onboarding checklists, and reporting hierarchy"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={tab === "directory" ? "primary" : "outline"} onClick={() => setTab("directory")}>
              Directory ({employees.length})
            </Button>
            <Button size="sm" variant={tab === "org" ? "primary" : "outline"} onClick={() => setTab("org")}>
              Departments & Roles
            </Button>
            <Button size="sm" variant={tab === "orgchart" ? "primary" : "outline"} onClick={() => setTab("orgchart")}>
              Org Chart
            </Button>
          </div>
        }
      />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {inviteLink && (
        <Card className="flex flex-wrap items-center justify-between gap-2 border-[#3F6A4F]/40 bg-[#3F6A4F]/10 py-3">
          <div className="min-w-0 flex-1 text-xs">
            <p className="font-semibold text-[#2F573E] dark:text-[#A9D5B8]">Employee Account Invite Link</p>
            <p className="truncate font-mono text-[11px]">{inviteLink}</p>
          </div>
          <Button
            size="sm"
            variant="success"
            onClick={() => {
              navigator.clipboard.writeText(inviteLink);
              setBanner("Invite link copied.");
            }}
          >
            <Copy className="h-3.5 w-3.5" /> Copy Invite Link
          </Button>
        </Card>
      )}

      {tab === "directory" && (
        <>
          {hasPermission("hrm:write") && (
            <Card className="space-y-3">
              <h3 className="text-sm font-bold">Register New Employee</h3>
              <form onSubmit={addEmployee} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                <Input required placeholder="First name" value={first} onChange={(e) => setFirst(e.target.value)} />
                <Input required placeholder="Last name" value={last} onChange={(e) => setLast(e.target.value)} />
                <Input required type="email" placeholder="Work email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                  <option value="">Department...</option>
                  {depts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
                <Select value={desigId} onChange={(e) => setDesigId(e.target.value)}>
                  <option value="">Designation...</option>
                  {desigs.map((d: any) => <option key={d.id} value={d.id}>{d.title}</option>)}
                </Select>
                <Select value={mgrId} onChange={(e) => setMgrId(e.target.value)}>
                  <option value="">Manager...</option>
                  {employees.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                </Select>
                <div className="flex flex-wrap items-center gap-3 sm:col-span-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={createLogin} onChange={(e) => setCreateLogin(e.target.checked)} />
                    <span>Also create login account & invite link</span>
                  </label>
                  {createLogin && (
                    <Select className="w-40 py-1 text-xs" value={loginRole} onChange={(e) => setLoginRole(e.target.value)}>
                      <option value="employee">Employee</option>
                      <option value="project_manager">Project Manager</option>
                      <option value="hr_manager">HR Manager</option>
                      <option value="finance_manager">Finance Manager</option>
                      <option value="department_manager">Department Manager</option>
                    </Select>
                  )}
                </div>
                <Button type="submit" className="sm:col-span-2"><Plus className="h-4 w-4" /> Register Employee</Button>
              </form>
            </Card>
          )}

          <Card>
            {employees.length === 0 ? (
              <EmptyState title="No employees registered yet" description="Add your first team member above. Create departments first under Departments & Roles if needed." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                    <tr>
                      <th className="py-2">ID</th>
                      <th className="py-2">Employee</th>
                      <th className="py-2">Department</th>
                      <th className="py-2">Role</th>
                      <th className="py-2">Docs</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {employees.map((e: any) => (
                      <tr key={e.id}>
                        <td className="py-2.5 font-mono text-[11px]">{e.employee_code}</td>
                        <td className="py-2.5">
                          <p className="font-semibold">{e.full_name}</p>
                          <p className="text-[11px] text-[#64748B]">{e.email}</p>
                        </td>
                        <td className="py-2.5">{e.department_name}</td>
                        <td className="py-2.5">{e.designation_title}</td>
                        <td className="py-2.5">
                          <Badge tone={e.documents_complete ? "success" : "warning"}>
                            {e.documents_complete ? "Complete" : "Incomplete"}
                          </Badge>
                        </td>
                        <td className="py-2.5">
                          <Badge tone={e.status === "active" ? "success" : e.status === "terminated" ? "danger" : "warning"}>{e.status}</Badge>
                        </td>
                        <td className="py-2.5">
                          {hasPermission("hrm:write") && (
                            <Button size="sm" variant="outline" onClick={() => setEditingEmp({ ...e })}>
                              <Edit3 className="h-3 w-3" /> Edit
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === "org" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="space-y-4">
            <h3 className="text-sm font-bold">Departments ({depts.length})</h3>
            {hasPermission("hrm:write") && (
              <form onSubmit={createDept} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input required placeholder="Department name" value={dName} onChange={(e) => setDName(e.target.value)} />
                <Input required placeholder="Code (e.g. ENG)" value={dCode} onChange={(e) => setDCode(e.target.value)} />
                <Button size="sm" type="submit"><Plus className="h-3.5 w-3.5" /> Add Dept</Button>
              </form>
            )}
            {depts.length === 0 ? (
              <EmptyState title="No departments yet" description="Create departments like Engineering, Finance, Operations, or HR." />
            ) : (
              <div className="space-y-2 text-xs">
                {depts.map((d: any) => (
                  <div key={d.id} className="flex justify-between rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="font-semibold">{d.name}</span>
                    <Badge tone="primary">{d.code}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h3 className="text-sm font-bold">Job Designations ({desigs.length})</h3>
            {hasPermission("hrm:write") && (
              <form onSubmit={createDesig} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <Input required className="sm:col-span-2" placeholder="Job title" value={desTitle} onChange={(e) => setDesTitle(e.target.value)} />
                <Select value={desLevel} onChange={(e) => setDesLevel(e.target.value)}>
                  <option>Junior</option>
                  <option>Mid</option>
                  <option>Senior</option>
                  <option>Lead</option>
                  <option>Executive</option>
                </Select>
                <Button size="sm" type="submit"><Plus className="h-3.5 w-3.5" /> Add Role</Button>
                <Select className="sm:col-span-4" value={desDept} onChange={(e) => setDesDept(e.target.value)}>
                  <option value="">Department (optional)...</option>
                  {depts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </form>
            )}
            {desigs.length === 0 ? (
              <EmptyState title="No designations yet" description="Create titles such as Software Engineer, Accountant, or Operations Lead." />
            ) : (
              <div className="space-y-2 text-xs">
                {desigs.map((d: any) => (
                  <div key={d.id} className="flex justify-between rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="font-semibold">{d.title}</span>
                    <Badge tone="accent">{d.level}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "orgchart" && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Organization Hierarchy</h3>
          {orgChart.length === 0 ? (
            <EmptyState title="Org chart is empty" description="Register employees and assign managers to visualize your reporting tree." />
          ) : (
            orgChart.map((root: any) => renderNode(root))
          )}
        </Card>
      )}

      {editingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="liquid-glass-card w-full max-w-lg rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#9f958a]/25 pb-2">
              <div>
                <h3 className="font-editorial text-xl font-bold">{editingEmp.full_name}</h3>
                <p className="text-xs text-[#918574]">{editingEmp.employee_code} • {editingEmp.email}</p>
              </div>
              <button onClick={() => setEditingEmp(null)} className="rounded-lg p-1 hover:bg-black/10"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={saveEmployeeUpdate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Employment Status</label>
                  <Select value={editingEmp.status} onChange={(e) => setEditingEmp({ ...editingEmp, status: e.target.value })}>
                    <option value="onboarding">Onboarding</option>
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="terminated">Terminated</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Department</label>
                  <Select value={editingEmp.department_id || ""} onChange={(e) => setEditingEmp({ ...editingEmp, department_id: e.target.value || null })}>
                    <option value="">Unassigned</option>
                    {depts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Designation</label>
                  <Select value={editingEmp.designation_id || ""} onChange={(e) => setEditingEmp({ ...editingEmp, designation_id: e.target.value || null })}>
                    <option value="">Staff</option>
                    {desigs.map((d: any) => <option key={d.id} value={d.id}>{d.title}</option>)}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Reporting Manager</label>
                  <Select value={editingEmp.manager_id || ""} onChange={(e) => setEditingEmp({ ...editingEmp, manager_id: e.target.value || null })}>
                    <option value="">None (Top Level)</option>
                    {employees.filter((x: any) => x.id !== editingEmp.id).map((x: any) => (
                      <option key={x.id} value={x.id}>{x.full_name}</option>
                    ))}
                  </Select>
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!editingEmp.documents_complete}
                  onChange={(e) => setEditingEmp({ ...editingEmp, documents_complete: e.target.checked })}
                />
                <span>All compliance & onboarding documents verified</span>
              </label>

              {Array.isArray(editingEmp.onboarding_checklist) && editingEmp.onboarding_checklist.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-[#9f958a]/25 p-3">
                  <p className="font-semibold text-[#918574]">Onboarding Checklist</p>
                  {editingEmp.onboarding_checklist.map((item: any, idx: number) => (
                    <label key={idx} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!item.completed}
                        onChange={(e) => {
                          const next = [...editingEmp.onboarding_checklist];
                          next[idx] = { ...next[idx], completed: e.target.checked };
                          setEditingEmp({ ...editingEmp, onboarding_checklist: next });
                        }}
                      />
                      <span className={item.completed ? "line-through opacity-60" : ""}>{item.step}</span>
                    </label>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingEmp(null)}>Cancel</Button>
                <Button type="submit" size="sm">Save Changes</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function AttendancePage() {
  const { user, hasPermission } = useAuth();
  const [empId, setEmpId] = useState("");
  const [corrId, setCorrId] = useState<number | null>(null);
  const [corrReason, setCorrReason] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const { data: logs = [], refetch } = useQuery({ queryKey: ["attendance"], queryFn: () => apiRequest("/attendance/") });
  const { data: report, refetch: refetchRep } = useQuery({ queryKey: ["att-report"], queryFn: () => apiRequest("/attendance/monthly-report") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  useEffect(() => {
    if (!empId && emps.length > 0 && user?.email) {
      const mine = emps.find((e: any) => e.email.toLowerCase() === user.email.toLowerCase());
      if (mine) setEmpId(String(mine.id));
    }
  }, [emps, user, empId]);

  const action = async (type: "check-in" | "check-out") => {
    if (!empId) return;
    setErr("");
    setMsg("");
    try {
      await apiRequest(`/attendance/${type}`, { method: "POST", body: JSON.stringify({ employee_id: Number(empId) }) });
      setMsg(`Recorded ${type} successfully.`);
      refetch();
      refetchRep();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const requestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrId) return;
    await apiRequest("/attendance/correction", {
      method: "POST",
      body: JSON.stringify({ attendance_id: corrId, reason: corrReason }),
    });
    setCorrId(null);
    setCorrReason("");
    setMsg("Correction request submitted.");
    refetch();
  };

  const decideCorrection = async (id: number, decision: string) => {
    await apiRequest(`/attendance/${id}/correction-decision`, {
      method: "POST",
      body: JSON.stringify({ decision, worked_hours: 8.0 }),
    });
    setMsg(`Correction ${decision}.`);
    refetch();
    refetchRep();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance & Shift Tracking" subtitle="Daily check-in/out, overtime calculation, corrections, and monthly reports" />
      <StatusBanner type="success" message={msg} />
      <StatusBanner type="error" message={err} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-sm font-bold">Quick Check-In / Check-Out</h3>
          {emps.length === 0 ? (
            <p className="text-xs text-[#918574]">Register employees in Human Resources before recording attendance.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Select className="flex-1" value={empId} onChange={(e) => setEmpId(e.target.value)}>
                <option value="">Select employee...</option>
                {emps.map((e: any) => (
                  <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>
                ))}
              </Select>
              <Button size="sm" onClick={() => action("check-in")}><UserCheck className="h-4 w-4" /> Check In</Button>
              <Button size="sm" variant="outline" onClick={() => action("check-out")}>Check Out</Button>
            </div>
          )}
        </Card>

        {report && (
          <Card className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-xs text-[#64748B]">Records ({report.month})</p>
              <p className="mt-1 text-xl font-bold">{report.total_records}</p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Worked Hours</p>
              <p className="mt-1 text-xl font-bold">{report.total_worked_hours}h</p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Late Arrivals</p>
              <p className="mt-1 text-xl font-bold text-[#F59E0B]">{report.late_arrivals}</p>
            </div>
          </Card>
        )}
      </div>

      <Card>
        {logs.length === 0 ? (
          <EmptyState title="No attendance records yet" description="Select an employee above and click Check In to record attendance." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                <tr>
                  <th className="py-2">Employee</th>
                  <th className="py-2">Date</th>
                  <th className="py-2">Check In / Out</th>
                  <th className="py-2">Hours</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Correction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((r: any) => (
                  <tr key={r.id}>
                    <td className="py-2.5 font-medium">{r.employee_name}</td>
                    <td className="py-2.5">{r.work_date}</td>
                    <td className="py-2.5 text-[11px]">
                      {r.check_in ? new Date(r.check_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"} /{" "}
                      {r.check_out ? new Date(r.check_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                    </td>
                    <td className="py-2.5">{r.worked_hours}h</td>
                    <td className="py-2.5"><Badge tone={r.status === "present" ? "success" : "warning"}>{r.status}</Badge></td>
                    <td className="py-2.5">
                      {r.correction_status === "pending" && hasPermission("leave:approve") ? (
                        <div className="flex gap-1">
                          <Button size="sm" variant="success" onClick={() => decideCorrection(r.id, "approved")}><Check className="h-3 w-3" /></Button>
                          <Button size="sm" variant="danger" onClick={() => decideCorrection(r.id, "rejected")}><X className="h-3 w-3" /></Button>
                        </div>
                      ) : r.correction_requested ? (
                        <Badge tone="accent">{r.correction_status}</Badge>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => setCorrId(r.id)}>Fix</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {corrId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="liquid-glass-card w-full max-w-md rounded-2xl p-6 space-y-3">
            <h3 className="font-editorial text-xl font-bold">Request Attendance Correction</h3>
            <form onSubmit={requestCorrection} className="space-y-3">
              <Input required placeholder="Reason (e.g. Forgot to clock out at 17:30)" value={corrReason} onChange={(e) => setCorrReason(e.target.value)} />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setCorrId(null)}>Cancel</Button>
                <Button type="submit" size="sm">Submit Request</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function LeavePage() {
  const { hasPermission } = useAuth();
  const [empId, setEmpId] = useState("");
  const [leaveType, setLeaveType] = useState("casual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: requests = [], refetch } = useQuery({ queryKey: ["leave-reqs"], queryFn: () => apiRequest("/leave/requests") });
  const { data: balances = [], refetch: refetchBals } = useQuery({ queryKey: ["leave-bals"], queryFn: () => apiRequest("/leave/balances") });
  const { data: holidays = [] } = useQuery({ queryKey: ["leave-holidays"], queryFn: () => apiRequest("/leave/holidays") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBanner("");
    try {
      await apiRequest("/leave/requests", {
        method: "POST",
        body: JSON.stringify({ employee_id: Number(empId), leave_type: leaveType, start_date: startDate, end_date: endDate, reason }),
      });
      setReason("");
      setBanner("Leave request submitted.");
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const decide = async (id: number, decision: string) => {
    setErr("");
    try {
      await apiRequest(`/leave/requests/${id}/decision`, { method: "POST", body: JSON.stringify({ decision }) });
      setBanner(`Leave request ${decision}.`);
      refetch();
      refetchBals();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Leave Management" subtitle="Leave applications, balances (casual/sick/earned), holidays, and approval workflows" />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      <Card>
        <h3 className="mb-3 text-sm font-bold">Apply for Leave</h3>
        <form onSubmit={submitLeave} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <Select required value={empId} onChange={(e) => setEmpId(e.target.value)}>
            <option value="">Employee...</option>
            {emps.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </Select>
          <Select value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
            <option value="casual">Casual Leave</option>
            <option value="sick">Sick Leave</option>
            <option value="earned">Earned Leave</option>
          </Select>
          <Input required type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input required type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <Input required minLength={3} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit" disabled={emps.length === 0}>Submit</Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Leave Requests ({requests.length})</h3>
          {requests.length === 0 ? (
            <EmptyState title="No leave requests" description="Submitted leave applications will appear here." />
          ) : (
            <div className="space-y-2.5">
              {requests.map((r: any) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <div>
                    <p className="font-semibold">{r.employee_name} — <span className="capitalize">{r.leave_type}</span> ({r.days_count}d)</p>
                    <p className="text-[11px] text-[#64748B]">{r.start_date} to {r.end_date} • {r.reason}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={r.status === "approved" ? "success" : r.status === "pending" ? "warning" : "danger"}>{r.status}</Badge>
                    {r.status === "pending" && hasPermission("leave:approve") && (
                      <>
                        <Button size="sm" variant="success" onClick={() => decide(r.id, "approved")}><Check className="h-3 w-3" /></Button>
                        <Button size="sm" variant="danger" onClick={() => decide(r.id, "rejected")}><X className="h-3 w-3" /></Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold">Employee Leave Balances</h3>
          {balances.length === 0 ? (
            <EmptyState title="No employee balances" description="Leave balances are automatically created when employees are registered." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                <tr><th className="py-2">Employee</th><th className="py-2">Casual</th><th className="py-2">Sick</th><th className="py-2">Earned</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {balances.map((b: any) => (
                  <tr key={b.id}>
                    <td className="py-2 font-medium">{b.employee_name}</td>
                    <td className="py-2">{b.casual_remaining}/{b.casual_total}</td>
                    <td className="py-2">{b.sick_remaining}/{b.sick_total}</td>
                    <td className="py-2">{b.earned_remaining}/{b.earned_total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold">Holiday Calendar</h3>
          <div className="space-y-2 text-xs">
            {holidays.map((h: any) => (
              <div key={h.date} className="flex justify-between rounded-lg border border-slate-100 p-2 dark:border-slate-800">
                <span className="font-medium">{h.name}</span>
                <span className="font-mono text-[#64748B]">{h.date}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function PayrollPage() {
  const { hasPermission } = useAuth();
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");
  const [empId, setEmpId] = useState("");
  const [basicSal, setBasicSal] = useState("");
  const [housing, setHousing] = useState("0");
  const [transport, setTransport] = useState("0");
  const [taxRate, setTaxRate] = useState("15");

  const { data: history = [], refetch } = useQuery({ queryKey: ["payroll-history"], queryFn: () => apiRequest("/payroll/history") });
  const { data: structures = [], refetch: refetchStructs } = useQuery({ queryKey: ["salary-structs"], queryFn: () => apiRequest("/payroll/structures") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  const saveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBanner("");
    try {
      await apiRequest("/payroll/structures", {
        method: "POST",
        body: JSON.stringify({
          employee_id: Number(empId),
          basic_salary: Number(basicSal),
          housing_allowance: Number(housing || 0),
          transport_allowance: Number(transport || 0),
          tax_rate_percent: Number(taxRate),
        }),
      });
      setBasicSal("");
      setBanner("Salary structure saved.");
      refetchStructs();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const runPayroll = async () => {
    setErr("");
    setBanner("");
    try {
      const res = await apiRequest("/payroll/run", {
        method: "POST",
        body: JSON.stringify({ pay_period: period, compliance_verified: true }),
      });
      setBanner(`Processed ${res.processed_count} payslip(s) for ${period}. ${res.compliance_notice}`);
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll & Compensation"
        subtitle="Configurable salary structures, tax calculations, and statutory compliance verification"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportCsv(
                  "nexora-payslips.csv",
                  ["Payslip", "Employee", "Period", "Gross", "Tax", "Net", "Status"],
                  history.map((p: any) => [p.payslip_number, p.employee_name, p.pay_period, p.gross_pay, p.tax_amount, p.net_pay, p.status])
                )
              }
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {hasPermission("payroll:write") && (
              <>
                <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-40" />
                <Button onClick={runPayroll}>Run Monthly Payroll</Button>
              </>
            )}
          </div>
        }
      />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {hasPermission("payroll:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Configure Employee Salary Structure</h3>
          <form onSubmit={saveStructure} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
            <Select required value={empId} onChange={(e) => setEmpId(e.target.value)}>
              <option value="">Select employee...</option>
              {emps.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </Select>
            <Input required type="number" min="1" placeholder="Basic salary ($)" value={basicSal} onChange={(e) => setBasicSal(e.target.value)} />
            <Input type="number" min="0" placeholder="Housing ($)" value={housing} onChange={(e) => setHousing(e.target.value)} />
            <Input type="number" min="0" placeholder="Transport ($)" value={transport} onChange={(e) => setTransport(e.target.value)} />
            <Input required type="number" min="0" max="60" placeholder="Tax rate (%)" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
            <Button type="submit"><Plus className="h-4 w-4" /> Save Structure</Button>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Active Salary Structures ({structures.length})</h3>
          {structures.length === 0 ? (
            <EmptyState title="No salary structures" description="Configure a salary structure above before running payroll." />
          ) : (
            <div className="space-y-2 text-xs">
              {structures.map((s: any) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                  <div>
                    <p className="font-semibold">{s.employee_name}</p>
                    <p className="text-[11px] text-[#64748B]">Tax: {s.tax_rate_percent}% • Allowances: ${(s.housing_allowance + s.transport_allowance).toLocaleString()}</p>
                  </div>
                  <span className="font-bold">${s.basic_salary.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold">Payslips & Payroll History ({history.length})</h3>
          {history.length === 0 ? (
            <EmptyState title="No payroll runs yet" description="Configure salary structures and click Run Monthly Payroll above." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
                  <tr><th className="py-2">Payslip #</th><th className="py-2">Employee</th><th className="py-2">Period</th><th className="py-2">Gross</th><th className="py-2">Tax</th><th className="py-2">Net Pay</th><th className="py-2">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-2 font-mono text-[11px]">{p.payslip_number}</td>
                      <td className="py-2 font-medium">{p.employee_name}</td>
                      <td className="py-2">{p.pay_period}</td>
                      <td className="py-2">${p.gross_pay.toLocaleString()}</td>
                      <td className="py-2 text-[#DC2626]">-${p.tax_amount.toLocaleString()}</td>
                      <td className="py-2 font-bold text-[#16A34A]">${p.net_pay.toLocaleString()}</td>
                      <td className="py-2"><Badge tone="success">{p.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function RecruitmentPage() {
  const { hasPermission } = useAuth();
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("Remote / Hybrid");
  const [candJobId, setCandJobId] = useState("");
  const [candName, setCandName] = useState("");
  const [candEmail, setCandEmail] = useState("");
  const [banner, setBanner] = useState("");
  const [err, setErr] = useState("");

  const { data: jobs = [], refetch: refetchJobs } = useQuery({ queryKey: ["rec-jobs"], queryFn: () => apiRequest("/recruitment/jobs") });
  const { data: cands = [], refetch: refetchCands } = useQuery({ queryKey: ["rec-cands"], queryFn: () => apiRequest("/recruitment/candidates") });

  const createJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/recruitment/jobs", { method: "POST", body: JSON.stringify({ title, location }) });
      setTitle("");
      setBanner("Job opening published.");
      refetchJobs();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const toggleJob = async (id: number, current: string) => {
    const next = current === "open" ? "closed" : "open";
    await apiRequest(`/recruitment/jobs/${id}?status_val=${next}`, { method: "PATCH" });
    refetchJobs();
  };

  const addCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiRequest("/recruitment/candidates", {
        method: "POST",
        body: JSON.stringify({ job_opening_id: Number(candJobId), full_name: candName, email: candEmail }),
      });
      setCandName("");
      setCandEmail("");
      setBanner("Candidate added to pipeline.");
      refetchCands();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const advanceStage = async (id: number, stage: string, score?: number) => {
    await apiRequest(`/recruitment/candidates/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ stage, score }),
    });
    refetchCands();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Talent Acquisition & Recruitment" subtitle="Open requisitions, applicant pipeline, and interview evaluation" />
      <StatusBanner type="success" message={banner} />
      <StatusBanner type="error" message={err} />

      {hasPermission("recruitment:write") && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="mb-2 text-xs font-bold uppercase text-[#64748B]">Post Job Opening</h3>
            <form onSubmit={createJob} className="flex flex-wrap gap-2">
              <Input className="flex-1" required placeholder="Job opening title..." value={title} onChange={(e) => setTitle(e.target.value)} />
              <Input className="w-36" placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
              <Button type="submit" size="sm"><Plus className="h-4 w-4" /> Post</Button>
            </form>
          </Card>
          <Card>
            <h3 className="mb-2 text-xs font-bold uppercase text-[#64748B]">Register Candidate</h3>
            <form onSubmit={addCandidate} className="flex flex-wrap gap-2">
              <Select required className="w-40" value={candJobId} onChange={(e) => setCandJobId(e.target.value)}>
                <option value="">Opening...</option>
                {jobs.map((j: any) => <option key={j.id} value={j.id}>{j.title}</option>)}
              </Select>
              <Input required className="w-36" placeholder="Candidate name" value={candName} onChange={(e) => setCandName(e.target.value)} />
              <Input required type="email" className="flex-1" placeholder="Email" value={candEmail} onChange={(e) => setCandEmail(e.target.value)} />
              <Button type="submit" size="sm" disabled={jobs.length === 0}><Plus className="h-4 w-4" /> Add</Button>
            </form>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Job Requisitions ({jobs.length})</h3>
          {jobs.length === 0 ? (
            <EmptyState title="No job openings yet" description="Post a job opening above to start accepting candidates." />
          ) : (
            <div className="space-y-2.5 text-xs">
              {jobs.map((j: any) => (
                <div key={j.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <p className="font-semibold">{j.title}</p>
                    <p className="text-[11px] text-[#64748B]">{j.department_name} • {j.location}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={j.status === "open" ? "success" : "neutral"}>{j.status}</Badge>
                    {hasPermission("recruitment:write") && (
                      <Button size="sm" variant="outline" onClick={() => toggleJob(j.id, j.status)}>
                        {j.status === "open" ? "Close" : "Reopen"}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold">Candidate Pipeline ({cands.length})</h3>
          {cands.length === 0 ? (
            <EmptyState title="No candidates in pipeline" description="Register candidates for your open positions above." />
          ) : (
            <div className="space-y-2.5 text-xs">
              {cands.map((c: any) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <p className="font-semibold">{c.full_name} {c.score ? `(${c.score}/100)` : ""}</p>
                    <p className="text-[11px] text-[#64748B]">{c.job_title} • {c.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      placeholder="Score"
                      defaultValue={c.score || ""}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (val >= 1 && val <= 100 && val !== c.score) advanceStage(c.id, c.stage, val);
                      }}
                      className="w-20 py-1 text-xs"
                    />
                    <Select className="w-32 text-xs" value={c.stage} onChange={(e) => advanceStage(c.id, e.target.value)}>
                      <option value="applied">Applied</option>
                      <option value="screening">Screening</option>
                      <option value="interview">Interview</option>
                      <option value="offer">Offer</option>
                      <option value="hired">Hired</option>
                      <option value="rejected">Rejected</option>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
