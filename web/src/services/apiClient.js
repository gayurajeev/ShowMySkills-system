/**
 * Unified Resilient API Client for ShowMySkills.
 * Automatically injects authorization tokens, supports configurable base URLs,
 * enforces fast failover timeouts, and provides fallback data when backend is not running.
 */

export const getApiBaseUrl = () => {
  if (typeof window !== "undefined") {
    if (process.env.NEXT_PUBLIC_API_URL) {
      return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
    }
    const hostname = window.location.hostname;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return "http://localhost:5000/api";
    }
    return "https://api.showmyskills.xyphx.com/api";
  }
  return (
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
    "http://localhost:5000/api"
  );
};

export const tokenStorage = {
  // The app uses persistent login by default. Callers may opt into session storage.
  storageType: "localStorage",
  getAccessToken: () => {
    if (typeof window === "undefined") return null;
    return (
      localStorage.getItem("accessToken") ||
      sessionStorage.getItem("accessToken") ||
      localStorage.getItem("token") ||
      sessionStorage.getItem("token") ||
      null
    );
  },

  getRefreshToken: () => {
    if (typeof window === "undefined") return null;
    return (
      localStorage.getItem("refreshToken") ||
      sessionStorage.getItem("refreshToken") ||
      null
    );
  },

  setTokens: ({ accessToken, refreshToken, token }, storageType = "localStorage") => {
    if (typeof window === "undefined") return;
    const access = accessToken || token;
    const storage = storageType === "sessionStorage" ? sessionStorage : localStorage;
    const otherStorage = storageType === "sessionStorage" ? localStorage : sessionStorage;
    for (const key of ["token", "accessToken", "refreshToken", "authToken", "jwt"]) {
      storage.removeItem(key);
      otherStorage.removeItem(key);
    }
    if (access) storage.setItem("accessToken", access);
    if (refreshToken) {
      storage.setItem("refreshToken", refreshToken);
    }
  },

  clearTokens: () => {
    if (typeof window === "undefined") return;
    localStorage.removeItem("token");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    localStorage.removeItem("authToken");
    localStorage.removeItem("jwt");
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("accessToken");
    sessionStorage.removeItem("refreshToken");
    sessionStorage.removeItem("authToken");
    sessionStorage.removeItem("jwt");
  },
};

let refreshPromise = null;

function clearAuthenticationState() {
  tokenStorage.clearTokens();
  if (typeof window !== "undefined") {
    localStorage.removeItem("user");
  }
}

function storeUserProfile(data) {
  if (typeof window === "undefined" || !data || typeof data !== "object") {
    return;
  }

  const profile = data.user && typeof data.user === "object" ? data.user : data;
  const safeProfile = { ...profile };
  delete safeProfile.accessToken;
  delete safeProfile.refreshToken;
  delete safeProfile.token;
  localStorage.setItem("user", JSON.stringify(safeProfile));
  if (typeof window.dispatchEvent === "function" && typeof Event === "function") {
    window.dispatchEvent(new Event("user-updated"));
  }
}

async function refreshTokensDirectly() {
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) {
    clearAuthenticationState();
    throw new Error("No refresh token available");
  }

  const baseUrl = getApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      const err = new Error("Session expired. Please log in again.");
      err.status = res.status;
      throw err;
    }

    const json = await res.json();
    const payload = json.data || json;
    const accessToken = payload.accessToken || payload.token;
    if (!accessToken) {
      throw new Error("Session could not be refreshed. Please log in again.");
    }
    tokenStorage.setTokens({ accessToken, refreshToken: payload.refreshToken });
    return accessToken;
  } catch (error) {
    clearAuthenticationState();
    if (error?.status) throw error;
    throw new Error("Session could not be refreshed. Please log in again.");
  }
}

/**
 * Standard API request with timeout, auto-injected Bearer auth,
 * and automated silent token refresh on 401 expiration.
 */
export async function apiRequest(endpoint, method = "GET", body = null, customHeaders = {}, responseType = "json") {
  const baseUrl = getApiBaseUrl();
  const isAbsoluteUrl = /^https?:\/\//i.test(endpoint);
  const formattedEndpoint = isAbsoluteUrl
    ? endpoint
    : endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const requestUrl = isAbsoluteUrl ? formattedEndpoint : `${baseUrl}${formattedEndpoint}`;

  const headers = { ...customHeaders };

  const accessToken = tokenStorage.getAccessToken();
  if (accessToken && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const options = {
    method,
    headers,
    cache: "no-store",
  };

  if (body instanceof FormData) {
    options.body = body;
    // Do not set Content-Type for FormData; browser sets boundary
  } else if (body != null) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timeoutMs = body instanceof FormData ? 60000 : 15000;
  const timeoutId = setTimeout(
    () => controller.abort(new Error("Request timed out. Please try again.")),
    timeoutMs
  );
  options.signal = controller.signal;

  try {
    let res = await fetch(requestUrl, options);

    // Auto-refresh token if access token expired (HTTP 401 on authenticated endpoints)
    if (
      res.status === 401 &&
      !formattedEndpoint.includes("/auth/login") &&
      !formattedEndpoint.includes("/auth/google") &&
      !formattedEndpoint.includes("/auth/register") &&
      !formattedEndpoint.includes("/auth/refresh") &&
      tokenStorage.getRefreshToken()
    ) {
      try {
        const latestAccessToken = tokenStorage.getAccessToken();
        if (latestAccessToken && latestAccessToken !== accessToken) {
          headers.Authorization = `Bearer ${latestAccessToken}`;
          res = await fetch(requestUrl, { ...options, headers });
        } else {
          if (!refreshPromise) {
            refreshPromise = refreshTokensDirectly().finally(() => {
              refreshPromise = null;
            });
          }
          const newAccessToken = await refreshPromise;

          // Retry original request with newly issued access token
          const retryHeaders = {
            ...headers,
            Authorization: `Bearer ${newAccessToken}`,
          };
          const retryOptions = {
            ...options,
            headers: retryHeaders,
          };
          res = await fetch(requestUrl, retryOptions);
        }
      } catch {
        // Refresh token failed or revoked; proceed to error handling below
      }
    }

    clearTimeout(timeoutId);

    if (!res.ok) {
      let errorData = {};
      try {
        errorData = await res.json();
      } catch {
        // Not a JSON response
      }
      const err = new Error(
        errorData.message || `Request failed with HTTP status ${res.status}`
      );
      err.status = res.status;
      err.data = errorData;
      throw err;
    }

    return responseType === "blob" ? await res.blob() : await res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

/**
 * Health check probe for system status and /error diagnostics.
 * Evaluates both Express API server availability and MongoDB database state.
 */
export async function checkBackendHealth() {
  const baseUrl = getApiBaseUrl();
  const startTime = Date.now();

  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      cache: "no-store",
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(5000),
    });

    const latencyMs = Date.now() - startTime;
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (res.status === 200) {
      return {
        online: true,
        statusCode: 200,
        latencyMs,
        backend: payload?.services?.backend || { status: "up" },
        database: payload?.services?.database || { status: "connected" },
        message: payload?.message || "All core systems operational.",
        raw: payload,
      };
    } else if (res.status === 503) {
      return {
        online: true, // Express is responding, but service is degraded
        statusCode: 503,
        latencyMs,
        backend: payload?.services?.backend || { status: "up" },
        database: payload?.services?.database || {
          status: "disconnected",
          error: "MongoDB is not running or disconnected",
        },
        message:
          payload?.message || "Database service unavailable. MongoDB is not running.",
        raw: payload,
      };
    } else {
      return {
        online: true,
        statusCode: res.status,
        latencyMs,
        backend: payload?.services?.backend || { status: "unknown" },
        database: payload?.services?.database || { status: "unknown" },
        message: payload?.message || `HTTP ${res.status}`,
        raw: payload,
      };
    }
  } catch (err) {
    const latencyMs = Date.now() - startTime;
    return {
      online: false, // Express is NOT running or unreachable
      statusCode: 503,
      latencyMs,
      backend: {
        status: "offline",
        error: err.message || "Failed to connect to Express backend server.",
      },
      database: {
        status: "unknown",
        error: "Cannot check MongoDB status because backend server is not running.",
      },
      message: "Backend server is not running or unreachable at " + baseUrl,
      raw: { error: err.message },
    };
  }
}

/**
 * Executes a direct API request and unwraps the response data.
 * @param {string} endpoint - API route relative to /api
 * @param {string} method - HTTP method
 * @param {any} body - Request body
 * @param {Function} [transformFn] - Optional transformer function applied to real API data
 */
export async function apiFetch(
  endpoint,
  method = "GET",
  body = null,
  transformFn = null
) {
  const json = await apiRequest(endpoint, method, body);
  const data = json.data !== undefined ? json.data : json;
  if (transformFn && typeof transformFn === "function") {
    return transformFn(data);
  }
  return data;
}

/**
 * Standard API request unwrap with safe error handling (returns null/empty, never dummy data).
 */
export async function apiFetchWithFallback(
  endpoint,
  method = "GET",
  body = null,
  fallbackData = null,
  transformFn = null
) {
  try {
    const json = await apiRequest(endpoint, method, body);
    const data = json.data !== undefined ? json.data : json;
    if (transformFn && typeof transformFn === "function") {
      return transformFn(data);
    }
    return data;
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[ShowMySkills API Error] ${method} ${endpoint}: ${err.message}`);
    }
    return fallbackData;
  }
}

// ─────────────────────────────────────────────────────────────
// DOMAIN-SPECIFIC DATABASE API SERVICES
// ─────────────────────────────────────────────────────────────

export const authService = {
  login: async (email, password, role) => {
    const res = await apiRequest("/auth/login", "POST", { email, password, role });
    const payload = res?.data;
    const accessToken = payload?.accessToken || payload?.token;
    if (!accessToken) {
      throw new Error(res?.message || "Authentication response did not include an access token.");
    }
    tokenStorage.setTokens({
      accessToken,
      refreshToken: payload.refreshToken,
    });
    storeUserProfile(payload);
    return res;
  },

  googleAuth: async ({ idToken, role }) => {
    const res = await apiRequest("/auth/google", "POST", { idToken, role });
    const payload = res?.data;
    const token = payload?.accessToken || payload?.token;
    if (!token) {
      throw new Error(res?.message || "Google authentication response did not include an access token.");
    }
    tokenStorage.setTokens({
      accessToken: token,
      refreshToken: payload.refreshToken,
    });
    storeUserProfile(payload);
    return res;
  },

  updateTwoFactor: (enabled, challengeId, code) =>
    apiRequest("/auth/two-factor", "POST", { enabled, challengeId, code }),

  register: async (userData) => {
    const res = await apiRequest("/auth/register", "POST", userData);
    if (res?.data?.accessToken || res?.data?.token) {
      tokenStorage.setTokens({
        accessToken: res.data.accessToken || res.data.token,
        refreshToken: res.data.refreshToken,
      });
      storeUserProfile(res.data);
    }
    return res;
  },

  getCurrentUser: async () => {
    return apiFetchWithFallback("/auth/me", "GET", null, null);
  },

  updateCurrentUser: async (profileData) => {
    return apiRequest("/auth/me", "PUT", profileData);
  },

  updateSettings: async (settingsData) => {
    return apiRequest("/users/settings", "PUT", settingsData);
  },

  sendSignupOtp: async (email) => {
    return apiRequest("/auth/send-otp", "POST", { email });
  },

  verifySignupOtp: async (email, otp) => {
    return apiRequest("/auth/verify-otp", "POST", { email, otp });
  },

  verifyEmail: async (email, otp) => {
    const res = await apiRequest("/auth/verify-email", "POST", { email, otp });
    if (res?.data) {
      if (res.data.accessToken || res.data.token) {
        tokenStorage.setTokens({
          accessToken: res.data.accessToken || res.data.token,
          refreshToken: res.data.refreshToken,
        });
      }
      storeUserProfile(res.data);
    }
    return res;
  },

  refresh: async () => {
    return refreshTokensDirectly();
  },

  logout: async () => {
    const refreshToken = tokenStorage.getRefreshToken();
    try {
      if (refreshToken) {
        await apiRequest("/auth/logout", "POST", { refreshToken });
      }
    } catch {}
    tokenStorage.clearTokens();
    if (typeof window !== "undefined") {
      localStorage.removeItem("user");
      sessionStorage.removeItem("user");
    }
    return { success: true };
  },

  revokeOtherSessions: async () => {
    const refreshToken = tokenStorage.getRefreshToken();
    return apiRequest("/auth/logout-all", "POST", {
      keepCurrent: Boolean(refreshToken),
      currentRefreshToken: refreshToken,
    });
  },

  logoutAll: async () => {
    try {
      await apiRequest("/auth/logout-all", "POST", { keepCurrent: false });
    } finally {
      tokenStorage.clearTokens();
      if (typeof window !== "undefined") {
        localStorage.removeItem("user");
        sessionStorage.removeItem("user");
      }
    }
    return { success: true };
  },

  forgotPassword: async (email) => {
    return apiRequest("/auth/forgot-password", "POST", { email });
  },

  resetPassword: async (email, otp, newPassword, token) => {
    return apiRequest("/auth/reset-password", "POST", { email, otp, newPassword, token });
  },
};

export const bookmarkService = {
  getMyBookmarks: async (type = null) => {
    const endpoint = type ? `/bookmarks?type=${encodeURIComponent(type)}` : "/bookmarks";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  toggleInternship: async (internshipId) => {
    return apiRequest(`/bookmarks/internships/${internshipId}`, "POST");
  },

  toggleCandidate: async (candidateId) => {
    return apiRequest(`/bookmarks/candidates/${candidateId}`, "POST");
  },
};

export const skillService = {
  list: async (category = null) => {
    const endpoint = category ? `/skills?category=${encodeURIComponent(category)}` : "/skills";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  getById: async (id) => {
    return apiFetchWithFallback(`/skills/${id}`, "GET", null, null);
  },

  submit: async (id, answers) => {
    return apiRequest(`/skills/${id}/submit`, "POST", { answers });
  },

  getMySubmissions: async () => {
    return apiFetchWithFallback("/skills/my-submissions", "GET", null, []);
  },
};

export const collegeService = {
  getStudents: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/users/college/students?${queryString}` : "/users/college/students";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  verifyStudentId: async (studentId, status = "approved") => {
    return apiRequest(`/admin/verifications/${studentId}`, "PUT", { status });
  },
};

export const verificationService = {
  submit: async (verificationData) => {
    return apiRequest("/verifications/submit", "POST", verificationData);
  },

  getMyStatus: async () => {
    return apiRequest("/verifications/my-status", "GET");
  },

  getMyRequests: async () => {
    const res = await apiFetchWithFallback("/verifications/my-status", "GET", null, null);
    return Array.isArray(res?.requests) ? res.requests : [];
  },

  fetchDocumentBlob: async (verificationId, index = null) => {
    const query =
      index !== null && index !== undefined && index !== ""
        ? `?index=${encodeURIComponent(index)}`
        : "";
    return apiRequest(
      `/verifications/${encodeURIComponent(verificationId)}/document${query}`,
      "GET",
      null,
      {},
      "blob"
    );
  },
};

export const internshipService = {
  list: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/internships?${queryString}` : "/internships";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  getById: async (id) => {
    return apiFetchWithFallback(`/internships/${id}`, "GET", null, null);
  },

  getByIdStrict: async (id) => {
    return apiRequest(`/internships/${encodeURIComponent(id)}`, "GET");
  },

  create: async (internshipData) => {
    return apiRequest("/internships", "POST", internshipData);
  },

  update: async (id, internshipData) => {
    return apiRequest(`/internships/${id}`, "PUT", internshipData);
  },

  delete: async (id) => {
    return apiRequest(`/internships/${id}`, "DELETE");
  },

  apply: async (internshipId, payloadOrNotes = "") => {
    const body =
      typeof payloadOrNotes === "object" && payloadOrNotes !== null
        ? { internshipId, ...payloadOrNotes }
        : { internshipId, notes: payloadOrNotes };
    return apiRequest("/applications/apply", "POST", body);
  },

  getDefaultQuestions: async () => {
    return apiFetchWithFallback("/internships/company/default-questions", "GET", null, []);
  },

  updateDefaultQuestions: async (questions) => {
    return apiRequest("/internships/company/default-questions", "PUT", { questions });
  },

  toggleBookmark: async (internshipId) => {
    return apiRequest(`/bookmarks/internships/${internshipId}`, "POST");
  },
};

export const companyService = {
  getByHandle: async (handle) => {
    const clean = encodeURIComponent(String(handle || "").trim().replace(/^@+/, ""));
    return apiFetch(`/users/company/${clean}`, "GET");
  },
};

export const peopleService = {
  listPage: async (params) => apiRequest(`/users?${new URLSearchParams(params)}`),

  list: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/users?${queryString}` : "/users";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  getById: async (id) => {
    return apiFetchWithFallback(`/users/${id}`, "GET", null, null);
  },

  listColleges: async () => {
    return apiFetchWithFallback("/users/colleges", "GET", null, []);
  },

  addCollege: async ({ name, shortName = "" }) => {
    return apiRequest("/users/colleges", "POST", { name, shortName });
  },
};

export const applicationService = {
  getMyApplications: async () => {
    return apiFetchWithFallback("/applications/my-applications", "GET", null, []);
  },

  getCompanyApplications: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString
      ? `/applications/company-applications?${queryString}`
      : "/applications/company-applications";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  updateStatus: async (applicationId, status, notes = "") => {
    return apiRequest(`/applications/${applicationId}/status`, "PUT", {
      status,
      notes,
    });
  },
};

export const chatService = {
  getConversations: async () => {
    return apiFetchWithFallback("/chats/conversations", "GET", null, []);
  },

  getMessages: async (conversationId) => {
    return apiFetchWithFallback(
      `/chats/conversations/${conversationId}/messages`,
      "GET",
      null,
      []
    );
  },

  sendMessage: async (text, receiverId, conversationId = null) => {
    return apiRequest("/chats/messages", "POST", {
      text,
      receiverId,
      conversationId,
    });
  },

  markAsRead: async (conversationId) => {
    return apiRequest(`/chats/conversations/${conversationId}/read`, "PUT");
  },
};

export const launchpadService = {
  list: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/launchpad?${queryString}` : "/launchpad";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  create: async (payload) => {
    return apiRequest("/launchpad", "POST", payload);
  },

  update: async (id, payload) => {
    return apiRequest(`/launchpad/${id}`, "PUT", payload);
  },

  remove: async (id) => {
    return apiRequest(`/launchpad/${id}`, "DELETE");
  },

  recordClick: async (id) => {
    return apiRequest(`/launchpad/${id}/click`, "POST");
  },
};

export async function switchPortal(role) {
  if (role === "admin") {
    window.location.assign("/login?role=admin");
    return;
  }
  const payload = await apiFetch("/auth/switch-role", "POST", { role });
  tokenStorage.setTokens(payload);
  storeUserProfile(payload);
  window.location.assign(payload.activeRole === "student" ? "/student/internships" : "/ambassador/launchpad");
}

export const adminService = {
  getOverview: async () => {
    return apiFetchWithFallback("/admin/overview", "GET", null, null);
  },

  getColleges: async () => {
    return apiRequest("/admin/colleges", "GET");
  },

  updateCollege: async ({ name, newName }) => {
    return apiRequest("/admin/colleges", "PUT", { name, newName });
  },

  deleteCollege: async ({ name, mergeInto = "" }) => {
    return apiRequest("/admin/colleges", "DELETE", { name, mergeInto });
  },

  deleteUser: async (userId) => {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}`, "DELETE");
  },

  getUserById: async (userId) => {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}`, "GET");
  },

  updateUser: async (userId, payload) => {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}`, "PUT", payload);
  },

  getUsers: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/admin/users?${queryString}` : "/admin/users";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  getUserDirectory: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/admin/users?${queryString}` : "/admin/users";
    try {
      const json = await apiRequest(endpoint, "GET");
      const users = Array.isArray(json?.data) ? json.data : [];
      const pagination = json?.pagination || {
        page: Number(params.page) || 1,
        limit: Number(params.limit) || 20,
        total: users.length,
        totalPages: Math.ceil(users.length / (Number(params.limit) || 20)) || 1,
      };
      return { users, pagination };
    } catch {
      return {
        users: [],
        pagination: {
          page: Number(params.page) || 1,
          limit: Number(params.limit) || 20,
          total: 0,
          totalPages: 1,
        },
      };
    }
  },

  updateRoleTag: async (userId, roleTag) => {
    return apiRequest(`/admin/users/${userId}/role-tag`, "PUT", { roleTag });
  },

  moderateInternship: async (internshipId, data) => {
    return apiRequest(`/admin/internships/${internshipId}/moderate`, "PUT", data);
  },

  getVerifications: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString
      ? `/admin/verifications?${queryString}`
      : "/admin/verifications";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  reviewVerification: async (verificationId, status, extra = "") => {
    const payload =
      typeof extra === "string"
        ? { status, rejectionReason: extra }
        : { status, ...(extra || {}) };
    return apiRequest(`/admin/verifications/${encodeURIComponent(verificationId)}`, "PUT", payload);
  },

  batchReviewVerifications: async (decisions = []) => {
    return apiRequest("/admin/verifications/batch", "POST", { decisions });
  },

  sendVerificationMessage: async (verificationId, message) => {
    return apiRequest(
      `/admin/verifications/${encodeURIComponent(verificationId)}/message`,
      "POST",
      { message }
    );
  },

  getAnalytics: async () => {
    return apiFetchWithFallback("/admin/analytics", "GET", null, null);
  },

  getAdminApplications: async (status = "pending") => {
    const rows = await apiFetch("/admin/role-applications?role=admin&status=" + status);
    return rows.map(row => ({ ...row, name:row.userId?.name, email:row.userId?.email, photoUrl:row.userId?.profileIcon }));
  },
  approveAdminApplication: id => apiFetch("/admin/role-applications/" + id + "/approve", "POST", { confirmed:true }),
  rejectAdminApplication: (id, reason) => apiFetch("/admin/role-applications/" + id + "/reject", "POST", { confirmed:true, reason }),

  getTickets: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/admin/tickets?${queryString}` : "/admin/tickets";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  getTicketById: async (ticketId) => {
    return apiFetchWithFallback(`/admin/tickets/${ticketId}`, "GET", null, null);
  },

  updateTicket: async (ticketId, data = {}) => {
    return apiRequest(`/admin/tickets/${ticketId}`, "PUT", data);
  },

  updateTicketStatus: async (ticketId, status, notes = "") => {
    return apiRequest(`/admin/tickets/${ticketId}/status`, "PUT", { status, notes });
  },

  replyTicket: async (ticketId, message, status = null) => {
    const body = { message };
    if (status) body.status = status;
    return apiRequest(`/admin/tickets/${ticketId}/reply`, "POST", body);
  },
};

export const notificationService = {
  list: async () => {
    return apiFetchWithFallback("/notifications", "GET", null, []);
  },

  markRead: async (notificationId = null) => {
    return apiRequest("/notifications/mark-read", "PUT", { notificationId });
  },
};

export const supportService = {
  getFaqs: async (search = "") => {
    const endpoint = search ? `/support/faqs?search=${encodeURIComponent(search)}` : "/support/faqs";
    return apiFetchWithFallback(endpoint, "GET", null, []);
  },

  submitTicket: async (ticketData) => {
    return apiRequest("/support/tickets", "POST", ticketData);
  },

  getMyTickets: async () => {
    return apiFetchWithFallback("/support/my-tickets", "GET", null, []);
  },
};

async function compressPosterIfNeeded(file, maxBytes = 850 * 1024) {
  if (
    typeof window === "undefined" ||
    !(file instanceof File) ||
    file.size <= maxBytes ||
    !/^image\/(jpeg|png|webp)$/i.test(file.type)
  ) {
    return file;
  }
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
      canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.85, 0.72, 0.6]) {
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality)
        );
        if (blob && (blob.size <= maxBytes || quality === 0.6)) {
          const baseName = (file.name || "poster").replace(/\.[^.]+$/, "");
          return new File([blob], `${baseName}.webp`, { type: "image/webp" });
        }
      }
      return file;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

export const uploadService = {
  uploadAvatar: async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest("/upload/avatar", "POST", formData);
  },
  uploadResume: async (file, { scope = "profile" } = {}) => {
    const formData = new FormData();
    formData.append("file", file);
    const endpoint =
      scope === "application" ? "/upload/resume?scope=application" : "/upload/resume";
    return apiRequest(endpoint, "POST", formData);
  },
  downloadResume: async (resumeUrl, applicationId = null) => {
    if (!applicationId && (typeof resumeUrl !== "string" || !resumeUrl.trim())) {
      throw new Error("No resume is available to download.");
    }
    const query = applicationId ? `?applicationId=${encodeURIComponent(applicationId)}` : "";
    return apiRequest(`/upload/resume/download${query}`, "GET", null, {}, "blob");
  },
  deleteResume: async () => {
    return apiRequest("/upload/resume", "DELETE");
  },

  uploadInternshipPoster: async (file) => {
    const uploadable = await compressPosterIfNeeded(file);
    const formData = new FormData();
    formData.append("file", uploadable);
    return apiRequest("/upload/internship-poster", "POST", formData);
  },

  uploadCompanyLogo: async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest("/upload/logo", "POST", formData);
  },
};

export const DEFAULT_PLANS = {
  student: [
    {
      _id: "student-free",
      role: "student",
      planKey: "free",
      name: "Free",
      badge: "Starter",
      price: "0",
      billingPeriod: "Forever",
      description: "Everything you need to get started and showcase your skills.",
      isPopular: false,
      buttonText: "Current plan",
      sortOrder: 1,
      features: [
        { text: "Build your student skill profile", included: true, placeholder: false },
        { text: "Browse & apply to internships", included: true, placeholder: false },
        { text: "Connect with peers & mentors", included: true, placeholder: false },
        { text: "Basic application tracking", included: true, placeholder: false },
        { text: "Priority profile visibility [Placeholder]", included: false, placeholder: true },
        { text: "Advanced career insights [Placeholder]", included: false, placeholder: true },
      ],
    },
    {
      _id: "student-plus",
      role: "student",
      planKey: "plus",
      name: "Plus",
      badge: "Level up",
      price: "___",
      billingPeriod: "/ month",
      description: "Enhanced tools to accelerate your internship and job applications.",
      isPopular: false,
      buttonText: "Upgrade to Plus",
      sortOrder: 2,
      features: [
        { text: "Everything in Free", included: true, placeholder: false },
        { text: "Priority profile visibility [Placeholder]", included: true, placeholder: true },
        { text: "Verified skill badges [Placeholder]", included: true, placeholder: true },
        { text: "Application status tracking & alerts [Placeholder]", included: true, placeholder: true },
        { text: "Direct mentor & recruiter insights [Placeholder]", included: false, placeholder: true },
      ],
    },
    {
      _id: "student-pro",
      role: "student",
      planKey: "pro",
      name: "Pro",
      badge: "Most popular",
      price: "___",
      billingPeriod: "/ month",
      description: "Extra tools and visibility to help you stand out.",
      isPopular: true,
      buttonText: "Upgrade to Pro",
      sortOrder: 3,
      features: [
        { text: "Everything in Free", included: true, placeholder: false },
        { text: "Priority profile visibility [Placeholder]", included: true, placeholder: true },
        { text: "Expanded portfolio showcase [Placeholder]", included: true, placeholder: true },
        { text: "Direct mentor & recruiter insights [Placeholder]", included: true, placeholder: true },
      ],
    },
  ],
  company: [
    {
      _id: "company-free",
      role: "company",
      planKey: "free",
      name: "Free",
      badge: "Starter",
      price: "0",
      billingPeriod: "Forever",
      description: "Core hiring tools to discover talented students and post internships.",
      isPopular: false,
      buttonText: "Current plan",
      sortOrder: 1,
      features: [
        { text: "Post up to 2 active internships", included: true, placeholder: false },
        { text: "Browse student talent directory", included: true, placeholder: false },
        { text: "Basic applicant review and status updates", included: true, placeholder: false },
        { text: "Direct student messaging", included: true, placeholder: false },
        { text: "Unlimited internship postings [Placeholder]", included: false, placeholder: true },
        { text: "Automated candidate skill matching [Placeholder]", included: false, placeholder: true },
      ],
    },
    {
      _id: "company-plus",
      role: "company",
      planKey: "plus",
      name: "Plus",
      badge: "Level up",
      price: "___",
      billingPeriod: "/ month",
      description: "Expanded recruitment tools for fast-growing hiring teams.",
      isPopular: false,
      buttonText: "Upgrade to Plus",
      sortOrder: 2,
      features: [
        { text: "Everything in Free", included: true, placeholder: false },
        { text: "Post up to 10 active internships", included: true, placeholder: false },
        { text: "Priority listing in student discovery feed", included: true, placeholder: false },
        { text: "Team collaboration & multi-recruiter access [Placeholder]", included: true, placeholder: true },
        { text: "Dedicated account manager & custom assessments [Placeholder]", included: false, placeholder: true },
      ],
    },
    {
      _id: "company-pro",
      role: "company",
      planKey: "pro",
      name: "Pro",
      badge: "Most popular",
      price: "___",
      billingPeriod: "/ month",
      description: "Full-scale enterprise talent acquisition and campus recruitment.",
      isPopular: true,
      buttonText: "Upgrade to Pro",
      sortOrder: 3,
      features: [
        { text: "Everything in Free & Plus", included: true, placeholder: false },
        { text: "Unlimited active internship postings", included: true, placeholder: false },
        { text: "Featured company badge & brand spotlight", included: true, placeholder: false },
        { text: "Automated candidate skill matching & screening [Placeholder]", included: true, placeholder: true },
        { text: "Dedicated talent advisor & campus drive support [Placeholder]", included: true, placeholder: true },
      ],
    },
  ],
};

export const planService = {
  getPlans: async (role = "student") => {
    const fallback = DEFAULT_PLANS[role] || DEFAULT_PLANS.student;
    return apiFetchWithFallback(`/plans?role=${encodeURIComponent(role)}`, "GET", null, fallback);
  },

  getAllAdminPlans: async () => {
    const fallback = [...DEFAULT_PLANS.student, ...DEFAULT_PLANS.company];
    return apiFetchWithFallback("/admin/plans", "GET", null, fallback);
  },

  updatePlan: async (planId, planData) => {
    return apiRequest(`/admin/plans/${planId}`, "PUT", planData);
  },

  resetPlans: async () => {
    return apiRequest("/admin/plans/reset", "POST");
  },
};
