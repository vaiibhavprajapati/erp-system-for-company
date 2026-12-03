const API_BASE = "/api/v1";

export function getToken(): string | null {
  return localStorage.getItem("nexora_access_token");
}

export function getActiveCompanyId(): string | null {
  return localStorage.getItem("nexora_active_company_id");
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const companyId = getActiveCompanyId();
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (companyId) {
    headers.set("X-Company-Id", companyId);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && path !== "/auth/login" && path !== "/auth/refresh") {
    const refresh = localStorage.getItem("nexora_refresh_token");
    if (refresh) {
      const refRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (refRes.ok) {
        const refData = await refRes.json();
        localStorage.setItem("nexora_access_token", refData.access_token);
        localStorage.setItem("nexora_refresh_token", refData.refresh_token);
        headers.set("Authorization", `Bearer ${refData.access_token}`);
        const retryRes = await fetch(`${API_BASE}${path}`, { ...options, headers });
        if (retryRes.ok) return retryRes.json();
      }
    }
    localStorage.removeItem("nexora_access_token");
    localStorage.removeItem("nexora_refresh_token");
    window.location.href = "/login";
    throw new Error("Session expired");
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || msg;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }

  return res.json();
}
