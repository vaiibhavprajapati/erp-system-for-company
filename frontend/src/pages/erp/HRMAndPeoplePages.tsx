import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, UserCheck, X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Badge, Button, Card, Input, PageHeader, Select, StatusBanner } from "@/components/ui/primitives";

export function HRMPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"directory" | "orgchart">("directory");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [deptId, setDeptId] = useState("");
  const [banner, setBanner] = useState("");

  const { data: employees = [], refetch } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });
  const { data: depts = [] } = useQuery({ queryKey: ["hrm-depts"], queryFn: () => apiRequest("/hrm/departments") });
  const { data: orgChart = [] } = useQuery({ queryKey: ["hrm-org"], queryFn: () => apiRequest("/hrm/org-chart") });

  const addEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/hrm/employees", {
      method: "POST",
      body: JSON.stringify({
        first_name: first,
        last_name: last,
        email,
        department_id: deptId ? Number(deptId) : null,
        status: "onboarding",
      }),
    });
    setFirst("");
    setLast("");
    setEmail("");
    setBanner("Employee registered with auto-generated ID and onboarding checklist.");
    refetch();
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
        subtitle="Employee lifecycle, departments, onboarding checklists, and reporting hierarchy"
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant={tab === "directory" ? "primary" : "outline"} onClick={() => setTab("directory")}>
              Directory
            </Button>
            <Button size="sm" variant={tab === "orgchart" ? "primary" : "outline"} onClick={() => setTab("orgchart")}>
              Org Chart
            </Button>
          </div>
        }
      />
      <StatusBanner type="success" message={banner} />

      {hasPermission("hrm:write") && tab === "directory" && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Register New Employee</h3>
          <form onSubmit={addEmployee} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <Input required placeholder="First name" value={first} onChange={(e) => setFirst(e.target.value)} />
            <Input required placeholder="Last name" value={last} onChange={(e) => setLast(e.target.value)} />
            <Input required type="email" placeholder="Work email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
              <option value="">Department...</option>
              {depts.map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
            <Button type="submit"><Plus className="h-4 w-4" /> Register</Button>
          </form>
        </Card>
      )}

      {tab === "directory" ? (
        <Card>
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
                      <Badge tone={e.status === "active" ? "success" : "warning"}>{e.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Organization Hierarchy</h3>
          {orgChart.map((root: any) => renderNode(root))}
        </Card>
      )}
    </div>
  );
}

export function AttendancePage() {
  const [empId, setEmpId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const { data: logs = [], refetch } = useQuery({ queryKey: ["attendance"], queryFn: () => apiRequest("/attendance/") });
  const { data: report } = useQuery({ queryKey: ["att-report"], queryFn: () => apiRequest("/attendance/monthly-report") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  const action = async (type: "check-in" | "check-out") => {
    if (!empId) return;
    setErr("");
    setMsg("");
    try {
      await apiRequest(`/attendance/${type}`, { method: "POST", body: JSON.stringify({ employee_id: Number(empId) }) });
      setMsg(`Recorded ${type} successfully.`);
      refetch();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance & Shift Tracking" subtitle="Daily check-in/out, overtime calculation, and monthly reports" />
      <StatusBanner type="success" message={msg} />
      <StatusBanner type="error" message={err} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-sm font-bold">Quick Check-In / Check-Out</h3>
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
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-[#64748B] dark:border-slate-800">
            <tr>
              <th className="py-2">Employee</th>
              <th className="py-2">Date</th>
              <th className="py-2">Shift</th>
              <th className="py-2">Hours</th>
              <th className="py-2">Late (m)</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((r: any) => (
              <tr key={r.id}>
                <td className="py-2.5 font-medium">{r.employee_name}</td>
                <td className="py-2.5">{r.work_date}</td>
                <td className="py-2.5">{r.shift_name}</td>
                <td className="py-2.5">{r.worked_hours}h</td>
                <td className="py-2.5">{r.late_minutes}</td>
                <td className="py-2.5"><Badge tone={r.status === "present" ? "success" : "warning"}>{r.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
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

  const { data: requests = [], refetch } = useQuery({ queryKey: ["leave-reqs"], queryFn: () => apiRequest("/leave/requests") });
  const { data: balances = [], refetch: refetchBals } = useQuery({ queryKey: ["leave-bals"], queryFn: () => apiRequest("/leave/balances") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/leave/requests", {
      method: "POST",
      body: JSON.stringify({ employee_id: Number(empId), leave_type: leaveType, start_date: startDate, end_date: endDate, reason }),
    });
    setReason("");
    setBanner("Leave request submitted.");
    refetch();
  };

  const decide = async (id: number, decision: string) => {
    await apiRequest(`/leave/requests/${id}/decision`, { method: "POST", body: JSON.stringify({ decision }) });
    refetch();
    refetchBals();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Leave Management" subtitle="Leave applications, balances (casual/sick/earned), and approval workflows" />
      <StatusBanner type="success" message={banner} />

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
          <Input required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit">Submit</Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Leave Requests</h3>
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
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold">Employee Leave Balances</h3>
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
        </Card>
      </div>
    </div>
  );
}

export function PayrollPage() {
  const { hasPermission } = useAuth();
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [banner, setBanner] = useState("");
  const [empId, setEmpId] = useState("");
  const [basicSal, setBasicSal] = useState("");
  const [taxRate, setTaxRate] = useState("18");
  const { data: history = [], refetch } = useQuery({ queryKey: ["payroll-history"], queryFn: () => apiRequest("/payroll/history") });
  const { data: structures = [], refetch: refetchStructs } = useQuery({ queryKey: ["salary-structs"], queryFn: () => apiRequest("/payroll/structures") });
  const { data: emps = [] } = useQuery({ queryKey: ["hrm-emps"], queryFn: () => apiRequest("/hrm/employees") });

  const saveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/payroll/structures", {
      method: "POST",
      body: JSON.stringify({
        employee_id: Number(empId),
        basic_salary: Number(basicSal),
        housing_allowance: 600,
        transport_allowance: 250,
        tax_rate_percent: Number(taxRate),
      }),
    });
    setBasicSal("");
    setBanner("Salary structure updated.");
    refetchStructs();
  };

  const runPayroll = async () => {
    const res = await apiRequest("/payroll/run", {
      method: "POST",
      body: JSON.stringify({ pay_period: period, compliance_verified: true }),
    });
    setBanner(`Processed ${res.processed_count} payslip(s) for ${period}. ${res.compliance_notice}`);
    refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll & Compensation"
        subtitle="Configurable salary structures, tax calculations, and statutory compliance verification"
        actions={
          hasPermission("payroll:write") && (
            <div className="flex items-center gap-2">
              <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-40" />
              <Button onClick={runPayroll}>Run Monthly Payroll</Button>
            </div>
          )
        }
      />
      <StatusBanner type="success" message={banner} />

      {hasPermission("payroll:write") && (
        <Card>
          <h3 className="mb-3 text-sm font-bold">Configure Employee Salary Structure</h3>
          <form onSubmit={saveStructure} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Select required value={empId} onChange={(e) => setEmpId(e.target.value)}>
              <option value="">Select employee...</option>
              {emps.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </Select>
            <Input required type="number" placeholder="Basic salary ($)" value={basicSal} onChange={(e) => setBasicSal(e.target.value)} />
            <Input required type="number" placeholder="Tax rate (%)" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
            <Button type="submit"><Plus className="h-4 w-4" /> Save Structure</Button>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Active Salary Structures</h3>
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
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold">Payslips & Payroll History</h3>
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
  const { data: jobs = [], refetch: refetchJobs } = useQuery({ queryKey: ["rec-jobs"], queryFn: () => apiRequest("/recruitment/jobs") });
  const { data: cands = [], refetch: refetchCands } = useQuery({ queryKey: ["rec-cands"], queryFn: () => apiRequest("/recruitment/candidates") });

  const createJob = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/recruitment/jobs", { method: "POST", body: JSON.stringify({ title, location }) });
    setTitle("");
    refetchJobs();
  };

  const addCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/recruitment/candidates", {
      method: "POST",
      body: JSON.stringify({ job_opening_id: Number(candJobId), full_name: candName, email: candEmail }),
    });
    setCandName("");
    setCandEmail("");
    refetchCands();
  };

  const advanceStage = async (id: number, stage: string) => {
    await apiRequest(`/recruitment/candidates/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) });
    refetchCands();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Talent Acquisition & Recruitment" subtitle="Open requisitions, applicant pipeline, and interview evaluation" />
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
              <Button type="submit" size="sm"><Plus className="h-4 w-4" /> Add</Button>
            </form>
          </Card>
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-sm font-bold">Open Requisitions ({jobs.length})</h3>
          <div className="space-y-2.5 text-xs">
            {jobs.map((j: any) => (
              <div key={j.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold">{j.title}</p>
                  <p className="text-[11px] text-[#64748B]">{j.department_name} • {j.location}</p>
                </div>
                <Badge tone="success">{j.status}</Badge>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h3 className="mb-3 text-sm font-bold">Candidate Pipeline ({cands.length})</h3>
          <div className="space-y-2.5 text-xs">
            {cands.map((c: any) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold">{c.full_name} {c.score ? `(${c.score}/100)` : ""}</p>
                  <p className="text-[11px] text-[#64748B]">{c.job_title} • {c.email}</p>
                </div>
                <Select className="w-32 text-xs" value={c.stage} onChange={(e) => advanceStage(c.id, e.target.value)}>
                  <option value="applied">Applied</option>
                  <option value="screening">Screening</option>
                  <option value="interview">Interview</option>
                  <option value="offer">Offer</option>
                  <option value="hired">Hired</option>
                  <option value="rejected">Rejected</option>
                </Select>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
