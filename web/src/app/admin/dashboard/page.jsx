"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  Building2,
  Briefcase,
  FileText,
  ShieldCheck,
  CheckCircle,
  AlertTriangle,
  LifeBuoy,
  RefreshCw,
  ChevronRight,
  ArrowUpRight,
  Clock,
  Eye,
  Check,
  X,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { useDialog } from "@/context/DialogContext";
import { adminService } from "@/services/apiClient";

export default function AdminDashboardPage() {
  const dialog = useDialog();
  // Overview metrics state
  const [metrics, setMetrics] = useState({
    activeStudents: 0,
    totalStudents: 0,
    totalCompanies: 0,
    companies: 0,
    openInternships: 0,
    activeInternships: 0,
    totalApplications: 0,
    applications: 0,
    pendingVerifications: 0,
    pendingAdminApplications: 0,
    openTickets: 0,
  });
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState(null);

  // Queue 1: Admin Access Applications
  const [adminApplications, setAdminApplications] = useState([]);
  const [adminAppsLoading, setAdminAppsLoading] = useState(true);

  // Queue 2: Verification & Credential Approvals
  const [verifications, setVerifications] = useState([]);
  const [verificationsLoading, setVerificationsLoading] = useState(true);

  // Queue 3: Tickets
  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);

  // Toast
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (message, type = "success") => {
    setToastMessage({ message, type });
    setTimeout(() => {
      setToastMessage((current) => (current?.message === message ? null : current));
    }, 4500);
  };

  // 1. Fetch overview metrics
  const loadOverview = useCallback(async () => {
    setMetricsLoading(true);
    setMetricsError(null);
    try {
      const res = await adminService.getOverview();
      if (res) {
        const rawMetrics = res.metrics || res;
        setMetrics({
          activeStudents: Number(rawMetrics.activeStudents ?? 0),
          totalStudents: Number(rawMetrics.totalStudents ?? 0),
          totalCompanies: Number(rawMetrics.totalCompanies ?? rawMetrics.companies ?? 0),
          companies: Number(rawMetrics.companies ?? rawMetrics.totalCompanies ?? 0),
          openInternships: Number(rawMetrics.openInternships ?? rawMetrics.activeInternships ?? 0),
          activeInternships: Number(rawMetrics.activeInternships ?? rawMetrics.openInternships ?? 0),
          totalApplications: Number(rawMetrics.totalApplications ?? rawMetrics.applications ?? 0),
          applications: Number(rawMetrics.applications ?? rawMetrics.totalApplications ?? 0),
          pendingVerifications: Number(rawMetrics.pendingVerifications ?? 0),
          pendingAdminApplications: Number(rawMetrics.pendingAdminApplications ?? 0),
          openTickets: Number(rawMetrics.openTickets ?? 0),
        });
      }
    } catch {
      setMetricsError("Unable to load live overview metrics. Showing current cache.");
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  // 2. Fetch admin access applications
  const loadAdminApplications = useCallback(async () => {
    setAdminAppsLoading(true);
    try {
      const res = await adminService.getAdminApplications("pending");
      if (Array.isArray(res)) {
        setAdminApplications(res);
      } else {
        setAdminApplications([]);
      }
    } catch {
      setAdminApplications([]);
    } finally {
      setAdminAppsLoading(false);
    }
  }, []);

  // 3. Fetch verification approvals
  const loadVerifications = useCallback(async () => {
    setVerificationsLoading(true);
    try {
      const res = await adminService.getVerifications({ status: "pending" });
      if (Array.isArray(res)) {
        setVerifications(res);
      } else {
        setVerifications([]);
      }
    } catch {
      setVerifications([]);
    } finally {
      setVerificationsLoading(false);
    }
  }, []);

  // 4. Fetch tickets
  const loadTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const res = await adminService.getTickets({ status: "open" });
      if (Array.isArray(res)) {
        setTickets(res);
      } else {
        setTickets([]);
      }
    } catch {
      setTickets([]);
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    loadAdminApplications();
    loadVerifications();
    loadTickets();
  }, [loadOverview, loadAdminApplications, loadVerifications, loadTickets]);

  // Actions: Quick Moderation from Dashboard
  const handleApproveAdminApp = async (appId) => {
    if (!(await dialog.confirm({ title: "Approve Admin Application", message: "Approve this Admin application?", confirmLabel: "Approve" }))) return;
    const target = adminApplications.find((a) => (a._id || a.id) === appId);
    setAdminApplications((prev) => prev.filter((a) => (a._id || a.id) !== appId));
    try {
      await adminService.approveAdminApplication(appId);
      showToast(
        `Approved ${target?.name || "applicant"}. Admin privileges granted.`,
        "success"
      );
      loadOverview();
    } catch (err) {
      showToast(err?.message || "Failed to approve admin application", "error");
      loadAdminApplications();
    }
  };

  const handleRejectAdminApp = async (appId) => {
    const reason = await dialog.prompt({
      title: "Reject Admin Application",
      message: "Enter a reason for rejecting this Admin application.",
      placeholder: "Rejection reason (at least 10 characters)",
      minLength: 10,
      tone: "danger",
      confirmLabel: "Continue",
    });
    if (!reason || !(await dialog.confirm({ title: "Confirm Rejection", message: "Permanently reject this Admin application?", confirmLabel: "Reject", tone: "danger" }))) return;
    const target = adminApplications.find((a) => (a._id || a.id) === appId);
    setAdminApplications((prev) => prev.filter((a) => (a._id || a.id) !== appId));
    try {
      await adminService.rejectAdminApplication(appId, reason);
      showToast(`Declined application for ${target?.name || "applicant"}.`, "info");
      loadOverview();
    } catch (err) {
      showToast(err?.message || "Failed to decline application", "error");
      loadAdminApplications();
    }
  };

  const handleApproveVerification = async (id) => {
    const target = verifications.find((v) => (v._id || v.id) === id);
    setVerifications((prev) => prev.filter((v) => (v._id || v.id) !== id));
    try {
      await adminService.reviewVerification(id, "approved");
      showToast(
        `Approved verification for ${target?.user?.name || target?.institution || "entity"}.`,
        "success"
      );
      loadOverview();
    } catch (err) {
      showToast(err?.message || "Failed to approve verification", "error");
      loadVerifications();
    }
  };

  const handleRejectVerification = async (id) => {
    const target = verifications.find((v) => (v._id || v.id) === id);
    setVerifications((prev) => prev.filter((v) => (v._id || v.id) !== id));
    try {
      await adminService.reviewVerification(id, "rejected", "Document audit requirements not met");
      showToast(`Rejected verification for ${target?.user?.name || target?.institution || "entity"}.`, "info");
      loadOverview();
    } catch (err) {
      showToast(err?.message || "Failed to reject verification", "error");
      loadVerifications();
    }
  };

  const currentCalendarYear = new Date().getFullYear();

  // Counts for the 3 queues
  const adminAppsCount = adminApplications.length;
  const verificationsCount = verifications.length;
  const ticketsCount = tickets.filter(
    (t) => !["resolved", "closed"].includes(t.status)
  ).length;

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative">
        <DashboardHeader subtitle={null} />

        <main className="flex-1 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          {/* Toast Notification Banner */}
          {toastMessage && (
            <div
              className={`mb-6 p-4 rounded-2xl border text-sm font-semibold flex items-center justify-between shadow-xs transition-all ${
                toastMessage.type === "error"
                  ? "bg-red-50 border-red-200 text-red-900"
                  : toastMessage.type === "info"
                  ? "bg-sky-50 border-sky-200 text-sky-900"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              <span className="flex items-center gap-2">
                {toastMessage.type === "error" ? (
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                ) : (
                  <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                )}
                <span>{toastMessage.message}</span>
              </span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-xs font-bold hover:underline cursor-pointer ml-4"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Page Heading & Refresh */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black text-gray-900 tracking-tight">Admin Overview</h1>
            </div>
            <button
              type="button"
              onClick={() => {
                loadOverview();
                loadAdminApplications();
                loadVerifications();
                loadTickets();
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors shadow-2xs self-start sm:self-auto cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${metricsLoading ? "animate-spin text-[#4B9C93]" : ""}`} />
              <span>Refresh Metrics</span>
            </button>
          </div>

          {/* Overview Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {/* 1. Active Students */}
            <Link
              href="/admin/users?role=student"
              aria-label="View Active Students in directory"
              className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between hover:border-[#4B9C93]/50 hover:shadow-md transition-all group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93] cursor-pointer block"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider group-hover:text-[#4B9C93] transition-colors flex items-center gap-1">
                  <span>Active Students</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#4B9C93]" />
                </span>
                <div className="w-9 h-9 rounded-xl bg-[#E6F7F3] text-[#4B9C93] flex items-center justify-center transition-transform group-hover:scale-105">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div>
                <div className="text-3xl font-extrabold text-gray-900 group-hover:text-[#0F5A51] transition-colors">
                  {metricsLoading ? "—" : (metrics.activeStudents ?? 0).toLocaleString()}
                </div>
                <div className="text-xs text-emerald-600 font-semibold mt-1 flex items-center justify-between">
                  <span>Enrolled (graduating ≥ {currentCalendarYear})</span>
                  <span className="text-[11px] text-[#4B9C93] font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                    View →
                  </span>
                </div>
              </div>
            </Link>

            {/* 2. Companies */}
            <Link
              href="/admin/users?role=company"
              aria-label="View Companies in directory"
              className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between hover:border-blue-300 hover:shadow-md transition-all group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer block"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider group-hover:text-blue-600 transition-colors flex items-center gap-1">
                  <span>Companies</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-blue-600" />
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center transition-transform group-hover:scale-105">
                  <Building2 className="w-5 h-5" />
                </div>
              </div>
              <div>
                <div className="text-3xl font-extrabold text-gray-900 group-hover:text-blue-700 transition-colors">
                  {metricsLoading ? "—" : (metrics.totalCompanies ?? 0).toLocaleString()}
                </div>
                <div className="text-xs text-blue-600 font-semibold mt-1 flex items-center justify-between">
                  <span>Registered company accounts</span>
                  <span className="text-[11px] text-blue-600 font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                    View →
                  </span>
                </div>
              </div>
            </Link>

            {/* 3. Open Internships */}
            <Link
              href="/admin/internships"
              aria-label="View Open Internships listings"
              className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between hover:border-purple-300 hover:shadow-md transition-all group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 cursor-pointer block"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider group-hover:text-purple-600 transition-colors flex items-center gap-1">
                  <span>Open Internships</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-purple-600" />
                </span>
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center transition-transform group-hover:scale-105">
                  <Briefcase className="w-5 h-5" />
                </div>
              </div>
              <div>
                <div className="text-3xl font-extrabold text-gray-900 group-hover:text-purple-700 transition-colors">
                  {metricsLoading ? "—" : (metrics.openInternships ?? 0).toLocaleString()}
                </div>
                <div className="text-xs text-purple-600 font-semibold mt-1 flex items-center justify-between">
                  <span>Active listings accepting applications</span>
                  <span className="text-[11px] text-purple-600 font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                    View →
                  </span>
                </div>
              </div>
            </Link>

            {/* 4. Applications */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Applications
                </span>
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
              </div>
              <div>
                <div className="text-3xl font-extrabold text-gray-900">
                  {metricsLoading ? "—" : (metrics.totalApplications ?? 0).toLocaleString()}
                </div>
                <div className="text-xs text-amber-600 font-semibold mt-1">
                  Total student submissions
                </div>
              </div>
            </div>
          </div>

          {metricsError && (
            <div className="mb-8 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between">
              <span>{metricsError}</span>
              <button
                type="button"
                onClick={loadOverview}
                className="font-bold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              BALANCED THREE WORK QUEUES (EQUAL VISUAL PRIORITY)
             ══════════════════════════════════════════════════════════ */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            {/* ──── QUEUE 1: ADMIN ACCESS APPLICATIONS ──── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-xs flex flex-col justify-between overflow-hidden hover:border-gray-200 transition-all">
              <div>
                {/* Header with Navigation Link & Prominent Count Badge */}
                <div className="p-5 border-b border-gray-100 bg-[#F9FAFB]/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-teal-50 text-[#009689] flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href="/admin/applications"
                        className="text-base font-extrabold text-gray-900 hover:text-[#009689] transition-colors flex items-center gap-1 group truncate"
                      >
                        <span className="truncate">Admin Access Applications</span>
                        <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-[#009689] shrink-0" />
                      </Link>
                    </div>
                  </div>

                  {/* Prominent notification-style count badge */}
                  <Link
                    href="/admin/applications"
                    title={`View ${adminAppsCount} pending admin applications`}
                    className={`min-w-10 h-10 px-3 rounded-2xl flex items-center justify-center font-black text-sm shadow-xs transition-transform hover:scale-105 shrink-0 ${
                      adminAppsCount > 0
                        ? "bg-teal-500 text-white ring-4 ring-teal-100 animate-pulse"
                        : "bg-gray-100 text-gray-400 border border-gray-200"
                    }`}
                  >
                    {adminAppsCount}
                  </Link>
                </div>

                {/* Queue Items Preview */}
                <div className="p-4 divide-y divide-gray-50 max-h-[360px] overflow-y-auto">
                  {adminAppsLoading ? (
                    <div className="p-6 text-center text-xs text-gray-400">Loading applications...</div>
                  ) : adminApplications.length === 0 ? (
                    <div className="p-8 text-center text-xs text-gray-400">
                      No pending admin applications. Queue is clear (0).
                    </div>
                  ) : (
                    adminApplications.slice(0, 4).map((app) => {
                      const appId = app._id || app.id;
                      return (
                        <div key={appId} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-2.5">
                            {app.photoUrl ? (
                              <img
                                src={app.photoUrl}
                                alt={app.name}
                                className="w-8 h-8 rounded-full object-cover border border-[#009689] shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-teal-100 text-[#009689] flex items-center justify-center font-bold text-xs shrink-0">
                                {app.name ? app.name.slice(0, 2).toUpperCase() : "AD"}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-gray-900 truncate">{app.name}</div>
                              <div className="text-[11px] text-gray-400 truncate">{app.email}</div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleApproveAdminApp(appId)}
                              title="Approve Admin"
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#009689] text-white hover:bg-[#007e73] transition-colors cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectAdminApp(appId)}
                              title="Reject Application"
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="p-3.5 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between">
                <span className="text-[11px] text-gray-500 font-medium">
                  {adminAppsCount > 0 ? `${adminAppsCount} awaiting review` : "Queue clear"}
                </span>
                <Link
                  href="/admin/applications"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#009689] hover:underline"
                >
                  <span>Open Applications Queue</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* ──── QUEUE 2: VERIFICATION & CREDENTIAL APPROVALS ──── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-xs flex flex-col justify-between overflow-hidden hover:border-gray-200 transition-all">
              <div>
                {/* Header with Navigation Link & Prominent Count Badge */}
                <div className="p-5 border-b border-gray-100 bg-[#F9FAFB]/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                      <CheckCircle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href="/admin/verifications"
                        className="text-base font-extrabold text-gray-900 hover:text-amber-600 transition-colors flex items-center gap-1 group truncate"
                      >
                        <span className="truncate">Verification & Credential Approvals</span>
                        <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-amber-600 shrink-0" />
                      </Link>
                    </div>
                  </div>

                  {/* Prominent notification-style count badge */}
                  <Link
                    href="/admin/verifications"
                    title={`View ${verificationsCount} pending verifications`}
                    className={`min-w-10 h-10 px-3 rounded-2xl flex items-center justify-center font-black text-sm shadow-xs transition-transform hover:scale-105 shrink-0 ${
                      verificationsCount > 0
                        ? "bg-amber-500 text-white ring-4 ring-amber-100 animate-pulse"
                        : "bg-gray-100 text-gray-400 border border-gray-200"
                    }`}
                  >
                    {verificationsCount}
                  </Link>
                </div>

                {/* Queue Items Preview */}
                <div className="p-4 divide-y divide-gray-50 max-h-[360px] overflow-y-auto">
                  {verificationsLoading ? (
                    <div className="p-6 text-center text-xs text-gray-400">Loading verification audits...</div>
                  ) : verifications.length === 0 ? (
                    <div className="p-8 text-center text-xs text-gray-400">
                      No pending verifications. Queue is clear (0).
                    </div>
                  ) : (
                    verifications.slice(0, 4).map((item) => {
                      const reqId = item._id || item.id;
                      const entityName =
                        item.user?.name || item.institution || item.name || "Applicant";
                      const docName = item.docName || item.skill || item.type || "Document";

                      return (
                        <div key={reqId} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-900 truncate">{entityName}</div>
                            <div className="text-[11px] text-gray-500 truncate flex items-center gap-1">
                              <span className="text-[#4B9C93] font-medium">{docName}</span>
                              <span className="text-gray-300">•</span>
                              <span className="text-gray-400">{item.type || "Verification"}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleApproveVerification(reqId)}
                              title="Approve"
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#4B9C93] text-white hover:bg-[#3d867e] transition-colors cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectVerification(reqId)}
                              title="Dismiss"
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="p-3.5 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between">
                <span className="text-[11px] text-gray-500 font-medium">
                  {verificationsCount > 0 ? `${verificationsCount} awaiting audit` : "Queue clear"}
                </span>
                <Link
                  href="/admin/verifications"
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                >
                  <span>Open Verification Queue</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* ──── QUEUE 3: TICKETS ──── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-xs flex flex-col justify-between overflow-hidden hover:border-gray-200 transition-all">
              <div>
                {/* Header with Navigation Link & Prominent Count Badge */}
                <div className="p-5 border-b border-gray-100 bg-[#F9FAFB]/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <LifeBuoy className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href="/admin/tickets"
                        className="text-base font-extrabold text-gray-900 hover:text-indigo-600 transition-colors flex items-center gap-1 group truncate"
                      >
                        <span className="truncate">Tickets</span>
                        <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-indigo-600 shrink-0" />
                      </Link>
                    </div>
                  </div>

                  {/* Prominent notification-style count badge */}
                  <Link
                    href="/admin/tickets"
                    title={`View ${ticketsCount} active tickets`}
                    className={`min-w-10 h-10 px-3 rounded-2xl flex items-center justify-center font-black text-sm shadow-xs transition-transform hover:scale-105 shrink-0 ${
                      ticketsCount > 0
                        ? "bg-indigo-600 text-white ring-4 ring-indigo-100 animate-pulse"
                        : "bg-gray-100 text-gray-400 border border-gray-200"
                    }`}
                  >
                    {ticketsCount}
                  </Link>
                </div>

                {/* Queue Items Preview */}
                <div className="p-4 divide-y divide-gray-50 max-h-[360px] overflow-y-auto">
                  {ticketsLoading ? (
                    <div className="p-6 text-center text-xs text-gray-400">Loading tickets...</div>
                  ) : tickets.length === 0 ? (
                    <div className="p-8 text-center text-xs text-gray-400">
                      No active tickets. Queue is clear (0).
                    </div>
                  ) : (
                    tickets.slice(0, 4).map((t) => {
                      const tId = t._id || t.id;
                      return (
                        <div key={tId} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-900 truncate">{t.subject}</div>
                            <div className="text-[11px] text-gray-500 truncate flex items-center gap-1">
                              <span className="font-semibold text-gray-700">{t.name}</span>
                              <span className="text-gray-300">•</span>
                              <span className="text-indigo-600">{t.category || "Inquiry"}</span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            <Link
                              href={`/admin/tickets`}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#181E29] text-white hover:bg-gray-800 transition-colors inline-block"
                            >
                              Review
                            </Link>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="p-3.5 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between">
                <span className="text-[11px] text-gray-500 font-medium">
                  {ticketsCount > 0 ? `${ticketsCount} awaiting response` : "Queue clear"}
                </span>
                <Link
                  href="/admin/tickets"
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
                >
                  <span>Open Tickets Queue</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
