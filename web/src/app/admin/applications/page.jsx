"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Search,
  RefreshCw,
  ArrowLeft,
  Calendar,
  Phone,
  Mail,
  UserCheck,
  X,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { adminService, ambassadorService } from "@/services/apiClient";

export default function AdminApplicationsPage() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [selectedApp, setSelectedApp] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [appToReject, setAppToReject] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [ambassadorRequests, setAmbassadorRequests] = useState([]);
  const [ambassadorLoading, setAmbassadorLoading] = useState(true);

  const showToast = (message, type = "success") => {
    setToastMessage({ message, type });
    setTimeout(() => {
      setToastMessage((cur) => (cur?.message === message ? null : cur));
    }, 4500);
  };

  const loadApplications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.getAdminApplications(statusFilter);
      if (Array.isArray(res)) {
        setApplications(res);
      } else {
        setApplications([]);
      }
    } catch (err) {
      setApplications([]);
      showToast(err?.message || "Failed to load admin applications", "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const loadAmbassadorRequests = useCallback(async () => {
    setAmbassadorLoading(true);
    try {
      const statusParam = statusFilter === "all" ? "" : statusFilter;
      const res = await ambassadorService.listRequests(statusParam);
      setAmbassadorRequests(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setAmbassadorRequests([]);
    } finally {
      setAmbassadorLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadApplications();
    loadAmbassadorRequests();
  }, [loadApplications, loadAmbassadorRequests]);

  const handleReviewAmbassador = async (requestId, decision) => {
    try {
      await ambassadorService.reviewRequest(requestId, { status: decision });
      setAmbassadorRequests((prev) =>
        prev.map((r) => (r._id === requestId ? { ...r, status: decision } : r))
      );
      showToast(`Campus Ambassador request ${decision}.`, "success");
    } catch (err) {
      showToast(err?.message || `Failed to ${decision} Campus Ambassador request`, "error");
    }
  };

  const handleApprove = async (appId) => {
    const target = applications.find((a) => (a._id || a.id) === appId);
    try {
      await adminService.approveAdminApplication(appId);
      setApplications((prev) =>
        prev.map((a) =>
          (a._id || a.id) === appId ? { ...a, status: "approved" } : a
        )
      );
      showToast(
        `Approved ${target?.name || "applicant"}. Admin privileges granted and photo activated.`,
        "success"
      );
    } catch (err) {
      showToast(err?.message || "Failed to approve application", "error");
    }
  };

  const handleConfirmReject = async () => {
    if (!appToReject) return;
    const appId = appToReject._id || appToReject.id;
    try {
      await adminService.rejectAdminApplication(
        appId,
        rejectReason.trim() || "Declined by core admin review"
      );
      setApplications((prev) =>
        prev.map((a) =>
          (a._id || a.id) === appId ? { ...a, status: "rejected" } : a
        )
      );
      showToast(`Rejected application for ${appToReject.name}.`, "info");
      setShowRejectModal(false);
      setAppToReject(null);
      setRejectReason("");
    } catch (err) {
      showToast(err?.message || "Failed to reject application", "error");
    }
  };

  const filteredApplications = useMemo(() => {
    return applications.filter((app) => {
      if (statusFilter !== "all" && app.status !== statusFilter) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (app.name || "").toLowerCase().includes(q) ||
        (app.email || "").toLowerCase().includes(q) ||
        (app.phone || "").toLowerCase().includes(q) ||
        (app.recommendedBy || "").toLowerCase().includes(q)
      );
    });
  }, [applications, statusFilter, search]);

  const pendingCount = applications.filter((a) => a.status === "pending").length;

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative">
        <DashboardHeader />

        <main className="flex-1 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          {/* Toast Notification */}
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

          {/* Breadcrumb & Navigation */}
          <div className="mb-4">
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Overview</span>
            </Link>
          </div>

          {/* Heading */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-teal-50 text-[#009689] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                    Admin Access Applications
                  </h1>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Review and authorize administrator candidates with official verification and public photo consent.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <span className="px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-teal-50 text-teal-800 border border-teal-200">
                {pendingCount} Pending Review
              </span>
              <button
                type="button"
                onClick={loadApplications}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#4B9C93]" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden mb-6">
            <div className="p-4 sm:p-6 bg-[#F8FAFC] border-b border-gray-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: "pending", label: "Pending" },
                  { key: "approved", label: "Approved" },
                  { key: "rejected", label: "Rejected" },
                  { key: "all", label: "All Applications" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      statusFilter === tab.key
                        ? "bg-[#181E29] text-white shadow-2xs"
                        : "bg-white border border-gray-200 text-gray-600 hover:bg-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search applicants by name, email, phone..."
                  className="w-full pl-9 pr-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#4B9C93]"
                />
              </div>
            </div>

            {/* Applications Table */}
            {loading ? (
              <div className="p-12 text-center text-xs text-gray-400">Loading admin applications...</div>
            ) : filteredApplications.length === 0 ? (
              <div className="p-12 text-center text-xs text-gray-400">
                No admin access applications match the current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-gray-600">
                  <thead className="bg-[#F9FAFB] text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100">
                    <tr>
                      <th className="py-3.5 px-6">Applicant</th>
                      <th className="py-3.5 px-6">DOB & Contact</th>
                      <th className="py-3.5 px-6">Recommender</th>
                      <th className="py-3.5 px-6">Photo Consent</th>
                      <th className="py-3.5 px-6">Status</th>
                      <th className="py-3.5 px-6 text-right">Moderation Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredApplications.map((app) => {
                      const appId = app._id || app.id;
                      const formattedDob = app.dob
                        ? new Date(app.dob).toLocaleDateString("en-US", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })
                        : "—";

                      return (
                        <tr key={appId} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              {app.photoUrl ? (
                                <img
                                  src={app.photoUrl}
                                  alt={app.name}
                                  className="w-10 h-10 rounded-full object-cover border border-[#009689]"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-teal-100 text-[#009689] flex items-center justify-center font-bold text-xs">
                                  {app.name ? app.name.slice(0, 2).toUpperCase() : "AD"}
                                </div>
                              )}
                              <div>
                                <div className="font-bold text-gray-900 text-sm">{app.name}</div>
                                <div className="text-xs text-gray-500 font-mono">{app.email}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-xs text-gray-600">
                            <div>
                              DOB: <span className="font-semibold text-gray-800">{formattedDob}</span>
                            </div>
                            <div className="text-gray-500">{app.phone || "No phone"}</div>
                          </td>
                          <td className="py-4 px-6 text-xs font-medium text-gray-800">
                            {app.recommendedBy || "Self-recommended"}
                          </td>
                          <td className="py-4 px-6">
                            {app.photoConsent ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                                <CheckCircle className="w-3 h-3 text-emerald-600" />
                                Public Icon Consent
                              </span>
                            ) : (
                              <span className="text-xs text-red-600 font-bold">No Consent</span>
                            )}
                          </td>
                          <td className="py-4 px-6">
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border capitalize ${
                                app.status === "approved"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : app.status === "rejected"
                                  ? "bg-red-50 text-red-800 border-red-200"
                                  : "bg-teal-50 text-teal-800 border-teal-200"
                              }`}
                            >
                              {app.status || "pending"}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedApp(app)}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                              View Details
                            </button>
                            {app.status === "pending" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleApprove(appId)}
                                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#009689] text-white hover:bg-[#007e73] transition-colors cursor-pointer shadow-2xs"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAppToReject(app);
                                    setShowRejectModal(true);
                                  }}
                                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Campus Ambassador Requests */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden mb-6">
            <div className="p-4 sm:p-6 bg-[#F8FAFC] border-b border-gray-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-gray-900">
                  Campus Ambassador Requests
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Students with verified company email IDs requesting Campus Ambassador Launchpad access.
                </p>
              </div>
              <button
                type="button"
                onClick={loadAmbassadorRequests}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ambassadorLoading ? "animate-spin text-[#4B9C93]" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>

            {ambassadorLoading ? (
              <div className="p-8 text-center text-sm text-gray-500">Loading ambassador requests...</div>
            ) : ambassadorRequests.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-500">
                No {statusFilter === "all" ? "" : statusFilter} Campus Ambassador requests found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50/70 text-[11px] font-bold uppercase tracking-wider text-gray-500 border-b border-gray-100">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Company &amp; Verified Email</th>
                      <th className="py-3 px-4">Reason</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs sm:text-sm">
                    {ambassadorRequests.map((reqItem) => (
                      <tr key={reqItem._id} className="hover:bg-gray-50/60">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-gray-900">{reqItem.user?.name || "Student"}</div>
                          <div className="text-xs text-gray-500">{reqItem.user?.email}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-gray-800">{reqItem.companyName}</div>
                          <div className="text-xs text-emerald-700 font-medium">
                            {reqItem.companyEmail} {reqItem.companyEmailVerified ? "✓ Verified" : ""}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-gray-600 max-w-xs truncate">
                          {reqItem.reason || "—"}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                              reqItem.status === "approved"
                                ? "bg-emerald-50 text-emerald-700"
                                : reqItem.status === "rejected"
                                ? "bg-red-50 text-red-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {reqItem.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                          {reqItem.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleReviewAmbassador(reqItem._id, "approved")}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#009689] text-white hover:bg-[#007e73] cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReviewAmbassador(reqItem._id, "rejected")}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Details Modal */}
          {selectedApp && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-gray-100 animate-in fade-in zoom-in-95">
                <div className="flex items-start justify-between pb-4 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <img
                      src={selectedApp.photoUrl}
                      alt={selectedApp.name}
                      className="w-12 h-12 rounded-full object-cover border-2 border-[#009689]"
                    />
                    <div>
                      <h3 className="font-bold text-gray-900 text-base">{selectedApp.name}</h3>
                      <div className="text-xs text-gray-500 font-mono">{selectedApp.email}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    className="p-1 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="py-4 space-y-3 text-xs text-gray-600">
                  <div>
                    <span className="font-bold text-gray-700">Phone:</span> {selectedApp.phone}
                  </div>
                  <div>
                    <span className="font-bold text-gray-700">Recommended By:</span>{" "}
                    {selectedApp.recommendedBy}
                  </div>
                  <div>
                    <span className="font-bold text-gray-700">Applicant Notes:</span>
                    <p className="mt-1 p-3 bg-gray-50 rounded-xl border border-gray-100 text-gray-800 leading-relaxed">
                      {selectedApp.notes || "No notes provided."}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Reject Reason Modal */}
          {showRejectModal && appToReject && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 animate-in fade-in zoom-in-95">
                <h3 className="font-bold text-gray-900 text-base mb-1">
                  Reject Admin Application
                </h3>
                <p className="text-xs text-gray-500 mb-4">
                  Provide an optional review feedback note for declining{" "}
                  <span className="font-bold text-gray-800">{appToReject.name}</span>.
                </p>

                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Credentials mismatch or identity could not be verified."
                  className="w-full p-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-[#4B9C93] mb-4"
                />

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRejectModal(false);
                      setAppToReject(null);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmReject}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700"
                  >
                    Confirm Rejection
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
