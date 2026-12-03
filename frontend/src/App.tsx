import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { ExecutiveDashboard } from "@/pages/ExecutiveDashboard";
import { CopilotPage } from "@/pages/ai/CopilotPage";
import { PolicyIntelligencePage } from "@/pages/ai/PolicyIntelligencePage";
import { AgentsPage } from "@/pages/ai/AgentsPage";
import { PredictivePage } from "@/pages/ai/PredictivePage";
import { MonitoringPage, WorkflowsPage } from "@/pages/ai/MonitoringAndWorkflowsPage";
import { AttendancePage, HRMPage, LeavePage, PayrollPage, RecruitmentPage } from "@/pages/erp/HRMAndPeoplePages";
import { DocumentsPage, FinancePage, InventoryPage, ProcurementPage, ProjectsPage } from "@/pages/erp/FinanceAndOpsPages";
import { BillingPage, RBACAdminPage, SuperAdminPage } from "@/pages/admin/AdminPages";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Initializing NEXORA AI...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<ExecutiveDashboard />} />
                <Route path="ai/copilot" element={<CopilotPage />} />
                <Route path="ai/policy" element={<PolicyIntelligencePage />} />
                <Route path="ai/agents" element={<AgentsPage />} />
                <Route path="ai/predictive" element={<PredictivePage />} />
                <Route path="ai/monitoring" element={<MonitoringPage />} />
                <Route path="workflows" element={<WorkflowsPage />} />
                <Route path="hrm" element={<HRMPage />} />
                <Route path="attendance" element={<AttendancePage />} />
                <Route path="leave" element={<LeavePage />} />
                <Route path="payroll" element={<PayrollPage />} />
                <Route path="recruitment" element={<RecruitmentPage />} />
                <Route path="finance" element={<FinancePage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="procurement" element={<ProcurementPage />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="documents" element={<DocumentsPage />} />
                <Route path="admin/rbac" element={<RBACAdminPage />} />
                <Route path="admin/billing" element={<BillingPage />} />
                <Route path="super-admin" element={<SuperAdminPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
