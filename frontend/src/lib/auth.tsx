import React, { createContext, useContext, useEffect, useState } from "react";
import { apiRequest } from "./api";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  company_id: number | null;
  is_super_admin: boolean;
}

export interface CompanyInfo {
  id: number;
  name: string;
  slug: string;
  currency: string;
}

interface AuthContextType {
  user: AuthUser | null;
  roleName: string;
  permissions: string[];
  company: CompanyInfo | null;
  accessibleCompanies: CompanyInfo[];
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  registerCompany: (payload: Record<string, string>) => Promise<void>;
  registerAccount: (payload: Record<string, string>) => Promise<void>;
  acceptInvite: (payload: { token: string; password: string; full_name?: string }) => Promise<void>;
  logout: () => void;
  switchCompany: (companyId: number) => void;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [roleName, setRoleName] = useState("employee");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [accessibleCompanies, setAccessibleCompanies] = useState<CompanyInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMe = async () => {
    const token = localStorage.getItem("nexora_access_token");
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest("/auth/me");
      setUser(data.user);
      setRoleName(data.role_name);
      setPermissions(data.permissions || []);
      setCompany(data.company);
      setAccessibleCompanies(data.accessible_companies || []);
      if (data.user.is_super_admin && !localStorage.getItem("nexora_active_company_id") && data.accessible_companies?.length) {
        localStorage.setItem("nexora_active_company_id", String(data.accessible_companies[0].id));
        setCompany(data.accessible_companies[0]);
      }
    } catch {
      localStorage.removeItem("nexora_access_token");
      localStorage.removeItem("nexora_refresh_token");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMe();
  }, []);

  const applyTokenPayload = (data: any) => {
    localStorage.setItem("nexora_access_token", data.access_token);
    localStorage.setItem("nexora_refresh_token", data.refresh_token);
    if (data.company?.id) {
      localStorage.setItem("nexora_active_company_id", String(data.company.id));
    } else {
      localStorage.removeItem("nexora_active_company_id");
    }
    setUser(data.user);
    setRoleName(data.role_name);
    setPermissions(data.permissions || []);
    setCompany(data.company);
  };

  const login = async (email: string, password: string) => {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    applyTokenPayload(data);
    await loadMe();
  };

  const registerCompany = async (payload: Record<string, string>) => {
    const data = await apiRequest("/auth/register-company", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    applyTokenPayload(data);
    await loadMe();
  };

  const registerAccount = async (payload: Record<string, string>) => {
    const data = await apiRequest("/auth/register-account", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    applyTokenPayload(data);
    await loadMe();
  };

  const acceptInvite = async (payload: { token: string; password: string; full_name?: string }) => {
    const data = await apiRequest("/auth/accept-invite", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    applyTokenPayload(data);
    await loadMe();
  };

  const logout = () => {
    localStorage.removeItem("nexora_access_token");
    localStorage.removeItem("nexora_refresh_token");
    localStorage.removeItem("nexora_active_company_id");
    setUser(null);
    setPermissions([]);
    setCompany(null);
  };

  const switchCompany = (companyId: number) => {
    localStorage.setItem("nexora_active_company_id", String(companyId));
    window.location.reload();
  };

  const hasPermission = (perm: string) => {
    if (user?.is_super_admin) return true;
    return permissions.includes(perm);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        roleName,
        permissions,
        company,
        accessibleCompanies,
        loading,
        login,
        registerCompany,
        registerAccount,
        acceptInvite,
        logout,
        switchCompany,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
