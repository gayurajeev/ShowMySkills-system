"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Lock,
  MessageSquare,
  PauseCircle,
  RotateCcw,
  Save,
  Search,
  Building2,
  X,
  XCircle,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { adminService, verificationService } from "@/services/apiClient";
import {
  buildStagedBatchPayload,
  isDraftDecisionValid,
  parseValidGraduationYear,
  sortVerificationRequestsFifo,
  validateAdminActionDialog,
} from "@/features/verification/verificationUtils.mjs";

function normalizeVerificationItem(raw) {
  if (!raw) return null;
  const id = String(raw.id || raw._id || "");
  const userObj = raw.user && typeof raw.user === "object" ? raw.user : null;
  const suppliedYear =
    raw.studentSuppliedGraduationYear ?? userObj?.graduationYear ?? raw.graduationYear ?? null;

  return {
    ...raw,
    id,
    _id: id,
    role: raw.role || userObj?.role || "student",
    applicantName: raw.applicantName || userObj?.name || "Unknown Applicant",
    applicantEmail: raw.applicantEmail || userObj?.email || "",
    institution: raw.institution || userObj?.college || "",
    department: raw.department || userObj?.branch || userObj?.course || "",
    headline: userObj?.headline || "",
    location: userObj?.location || "",
    collegeId: userObj?.collegeId || raw.collegeIdCode || "",
    collegeIdCode: raw.collegeIdCode || userObj?.collegeId || "",
    latestInternalNote: raw.latestInternalNote || "",
    graduationYear: raw.graduationYear ?? raw.confirmedGraduationYear ?? userObj?.graduationYear ?? null,
    studentSuppliedGraduationYear: suppliedYear,
    confirmedGraduationYear: raw.confirmedGraduationYear ?? null,
    graduationYearVerified: Boolean(userObj?.graduationYearVerified),
    submittedDate: raw.createdAt
      ? new Date(raw.createdAt).toLocaleString()
      : raw.submittedDate || "—",
    status: raw.status || "pending",
    docName: raw.docName || "Verification Document",
    hasDocument: Boolean(raw.hasDocument || raw.documentEndpoint),
    documents:
      Array.isArray(raw.documents) && raw.documents.length > 0
        ? raw.documents.map((doc, idx) => ({
            index: doc.index ?? idx,
            side: doc.side || (doc.docMimeType === "application/pdf" ? "combined" : idx === 0 ? "front" : "back"),
            label:
              doc.label ||
              (doc.docMimeType === "application/pdf"
                ? "Front & Back (PDF)"
                : idx === 0
                ? "Front"
                : "Back"),
            docName: doc.docName || raw.docName || `Document ${idx + 1}`,
            docMimeType: doc.docMimeType || "",
            docSizeBytes: Number(doc.docSizeBytes || 0),
            hasDocument: Boolean(doc.hasDocument ?? (raw.hasDocument || raw.documentEndpoint)),
          }))
        : Boolean(raw.hasDocument || raw.documentEndpoint)
        ? [
            {
              index: 0,
              side: raw.docMimeType === "application/pdf" ? "combined" : "front",
              label: raw.docMimeType === "application/pdf" ? "Front & Back (PDF)" : "Front",
              docName: raw.docName || "Verification Document",
              docMimeType: raw.docMimeType || "",
              docSizeBytes: Number(raw.docSizeBytes || 0),
              hasDocument: true,
            },
          ]
        : [],
  };
}

export default function AdminVerificationsPage() {
  const [verifications, setVerifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("pending");
  const [selectedId, setSelectedId] = useState(null);
  const [activeDocIndex, setActiveDocIndex] = useState(0);
  const [draftsById, setDraftsById] = useState({});
  const [savingBatch, setSavingBatch] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");

  // Private document preview state (fetched via authenticated blob proxy)
  const [docPreviewUrl, setDocPreviewUrl] = useState("");
  const [docPreviewLoading, setDocPreviewLoading] = useState(false);
  const [docPreviewError, setDocPreviewError] = useState("");

  // Message composer target & Hold/Reject confirmation dialog
  const [messageModalId, setMessageModalId] = useState(null);
  const [messageDraftText, setMessageDraftText] = useState("");
  const [actionDialog, setActionDialog] = useState(null); // { id, action, applicantName, studentMessage, internalNote, error }

  const fetchVerifications = useCallback(async () => {
    const res = await adminService.getVerifications({});
    const list = Array.isArray(res) ? res : [];
    const normalized = list.map(normalizeVerificationItem).filter(Boolean);
    setVerifications(sortVerificationRequestsFifo(normalized));
  }, []);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetchVerifications()
      .catch((err) => {
        if (mounted) setErrorMessage(err?.message || "Failed to load verification queue.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [fetchVerifications]);

  const selectedVer = useMemo(
    () => verifications.find((item) => item.id === selectedId) || null,
    [verifications, selectedId]
  );

  useEffect(() => {
    setActiveDocIndex(0);
  }, [selectedId]);

  const selectedDocuments = useMemo(() => {
    if (!selectedVer) return [];
    return Array.isArray(selectedVer.documents) ? selectedVer.documents : [];
  }, [selectedVer]);

  const activeDoc =
    selectedDocuments[activeDocIndex] || selectedDocuments[0] || null;

  // Load private document preview cleanly when opening a verification item or switching sides
  useEffect(() => {
    let active = true;
    let objectUrlToRevoke = "";

    setDocPreviewUrl("");
    setDocPreviewError("");

    if (!selectedVer || (!selectedVer.hasDocument && !activeDoc?.hasDocument)) {
      setDocPreviewLoading(false);
      return undefined;
    }

    const docIdx = activeDoc?.index ?? 0;
    setDocPreviewLoading(true);
    verificationService
      .fetchDocumentBlob(selectedVer.id, docIdx)
      .then((blob) => {
        if (!active) return;
        objectUrlToRevoke = URL.createObjectURL(blob);
        setDocPreviewUrl(objectUrlToRevoke);
      })
      .catch((err) => {
        if (active) {
          setDocPreviewError(err?.message || "Unable to load private ID document.");
        }
      })
      .finally(() => {
        if (active) setDocPreviewLoading(false);
      });

    return () => {
      active = false;
      if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    };
  }, [selectedVer, activeDoc]);

  const updateDraft = (id, patch) => {
    setErrorMessage("");
    setDraftsById((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {}),
        ...patch,
      },
    }));
  };

  const clearDraft = (id) => {
    setDraftsById((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const getEffectiveDraft = (item) => {
    const draft = draftsById[item.id] || {};
    const effectiveStatus = draft.status ?? item.status;
    const effectiveGradYear =
      draft.graduationYear !== undefined
        ? draft.graduationYear
        : item.graduationYear !== null && item.graduationYear !== undefined
        ? String(item.graduationYear)
        : "";
    return {
      status: effectiveStatus,
      graduationYear: effectiveGradYear,
      holdReason: draft.holdReason ?? item.holdReason ?? "",
      rejectionReason: draft.rejectionReason ?? item.rejectionReason ?? "",
      internalNote: draft.internalNote ?? item.latestInternalNote ?? "",
      message: draft.message ?? "",
      hasStagedDraft: Boolean(draftsById[item.id]),
      isValidChange: isDraftDecisionValid(item, draft),
    };
  };

  const openActionDialog = (item, action) => {
    const current = getEffectiveDraft(item);
    setErrorMessage("");
    setActionDialog({
      id: item.id,
      action,
      applicantName: item.applicantName,
      studentMessage: current.message || "",
      internalNote:
        current.internalNote ||
        (action === "on_hold" ? current.holdReason : current.rejectionReason) ||
        "",
      error: "",
    });
  };

  const handleConfirmActionDialog = (event) => {
    event?.preventDefault?.();
    if (!actionDialog) return;

    const validation = validateAdminActionDialog({
      action: actionDialog.action,
      studentMessage: actionDialog.studentMessage,
      internalNote: actionDialog.internalNote,
    });

    if (!validation.valid) {
      setActionDialog((prev) => (prev ? { ...prev, error: validation.error } : null));
      return;
    }

    const patch = {
      status: actionDialog.action,
      internalNote: validation.internalNote,
      message: validation.studentMessage,
      ...(actionDialog.action === "on_hold"
        ? { holdReason: validation.internalNote }
        : { rejectionReason: validation.internalNote }),
    };

    updateDraft(actionDialog.id, patch);
    setActionDialog(null);
    setToastMessage(
      `${actionDialog.action === "on_hold" ? "Hold" : "Reject / Changes"} staged. Press Save and Approve to apply.`
    );
    setTimeout(() => setToastMessage(""), 3500);
  };

  // Stage an action locally (never persists per-row click)
  const stageDecision = (item, targetStatus, extra = {}) => {
    if (targetStatus === "on_hold" || targetStatus === "rejected") {
      openActionDialog(item, targetStatus);
      return;
    }

    const current = getEffectiveDraft(item);
    const parsedYear = parseValidGraduationYear(
      extra.graduationYear !== undefined ? extra.graduationYear : current.graduationYear
    );
    const isStudent = String(item.role || "").toLowerCase() === "student";
    const resolvedMessage = String(
      extra.message !== undefined ? extra.message : current.message || ""
    ).trim();

    if (targetStatus === "approved" && isStudent && parsedYear === null) {
      setSelectedId(item.id);
      setErrorMessage(
        `${item.applicantName}: confirm or enter a valid 4-digit graduation year before staging approval.`
      );
      return;
    }

    if (targetStatus === "approved" && !resolvedMessage) {
      setSelectedId(item.id);
      setErrorMessage(
        `${item.applicantName}: enter a non-empty Message to Student before staging approval.`
      );
      return;
    }

    updateDraft(item.id, {
      status: targetStatus,
      ...(extra.graduationYear !== undefined ? { graduationYear: extra.graduationYear } : {}),
      ...(extra.holdReason !== undefined ? { holdReason: extra.holdReason } : {}),
      ...(extra.rejectionReason !== undefined ? { rejectionReason: extra.rejectionReason } : {}),
      ...(extra.internalNote !== undefined ? { internalNote: extra.internalNote } : {}),
      ...(extra.message !== undefined ? { message: extra.message } : {}),
    });
  };

  const handleOpenMessageComposer = (item) => {
    const existingMsg = draftsById[item.id]?.message || "";
    setMessageDraftText(existingMsg);
    setMessageModalId(item.id);
  };

  const handleStageMessage = (event) => {
    event.preventDefault();
    if (!messageModalId) return;
    const clean = messageDraftText.trim();
    if (!clean) {
      setErrorMessage("Enter a message before staging it.");
      return;
    }
    updateDraft(messageModalId, { message: clean });
    setMessageModalId(null);
    setMessageDraftText("");
    setToastMessage("Message staged. Press Save and Approve to send and apply changes.");
    setTimeout(() => setToastMessage(""), 3500);
  };

  const stagedDecisions = useMemo(
    () => buildStagedBatchPayload(verifications, draftsById),
    [verifications, draftsById]
  );

  const hasInvalidDraft = useMemo(() => {
    return Object.entries(draftsById).some(([id, draft]) => {
      const original = verifications.find((v) => v.id === id);
      if (!original) return false;
      const status = draft.status ?? original.status;
      const statusChanged = Boolean(draft.status && draft.status !== original.status);
      const gradVal =
        draft.graduationYear !== undefined ? draft.graduationYear : original.graduationYear;
      const hasText = gradVal !== undefined && gradVal !== null && String(gradVal).trim() !== "";
      const parsed = parseValidGraduationYear(gradVal);
      if (hasText && parsed === null) return true;
      if (
        status === "approved" &&
        String(original.role || "").toLowerCase() === "student" &&
        parsed === null
      ) {
        return true;
      }
      const cleanMessage = typeof draft.message === "string" ? draft.message.trim() : "";
      const cleanInternal =
        (typeof draft.internalNote === "string" ? draft.internalNote.trim() : "") ||
        (status === "on_hold" && typeof draft.holdReason === "string"
          ? draft.holdReason.trim()
          : status === "rejected" && typeof draft.rejectionReason === "string"
          ? draft.rejectionReason.trim()
          : "");
      if (statusChanged && status === "approved" && !cleanMessage) return true;
      if (statusChanged && status === "on_hold" && !cleanInternal) return true;
      if (statusChanged && status === "rejected" && (!cleanInternal || !cleanMessage)) return true;
      return false;
    });
  }, [draftsById, verifications]);

  const canSaveAndApprove = stagedDecisions.length > 0 && !hasInvalidDraft && !savingBatch;

  const handleSaveAndApprove = async () => {
    if (!canSaveAndApprove) return;
    setSavingBatch(true);
    setErrorMessage("");
    setToastMessage("");

    try {
      const result = await adminService.batchReviewVerifications(stagedDecisions);
      if (!result?.success) {
        throw new Error(result?.message || "Failed to save staged verification updates.");
      }

      // Clear only the decisions that were saved cleanly
      setDraftsById((prev) => {
        const next = { ...prev };
        for (const item of stagedDecisions) {
          delete next[item.id];
        }
        return next;
      });
      await fetchVerifications();
      if (selectedVer && stagedDecisions.some((d) => d.id === selectedVer.id)) {
        const approvedDecision = stagedDecisions.find(
          (d) => d.id === selectedVer.id && d.status === "approved"
        );
        if (approvedDecision) {
          setSelectedId(null);
        }
      }
      setToastMessage(
        result.message ||
          `Saved ${stagedDecisions.length} verification decision${stagedDecisions.length === 1 ? "" : "s"}.`
      );
      setTimeout(() => setToastMessage(""), 4000);
    } catch (err) {
      // Preserve staged drafts in draftsById so no unsaved admin edits are lost on error
      setErrorMessage(
        err?.message ||
          "Could not save verification changes. Your staged edits have been preserved."
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const filteredVerifications = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = verifications.filter((item) => {
      const matchSearch =
        !query ||
        item.applicantName.toLowerCase().includes(query) ||
        item.applicantEmail.toLowerCase().includes(query) ||
        item.institution.toLowerCase().includes(query) ||
        item.department.toLowerCase().includes(query) ||
        item.collegeIdCode.toLowerCase().includes(query) ||
        item.docName.toLowerCase().includes(query);

      const matchStatus = statusFilter === "all" ? true : item.status === statusFilter;
      return matchSearch && matchStatus;
    });

    // Pending requests stay strictly FIFO (oldest submitted first, newest last)
    return sortVerificationRequestsFifo(list);
  }, [verifications, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: verifications.length,
      pending: verifications.filter((v) => v.status === "pending").length,
      on_hold: verifications.filter((v) => v.status === "on_hold").length,
      approved: verifications.filter((v) => v.status === "approved").length,
      rejected: verifications.filter((v) => v.status === "rejected").length,
    }),
    [verifications]
  );

  const messageTargetItem = useMemo(
    () => verifications.find((v) => v.id === messageModalId) || null,
    [verifications, messageModalId]
  );

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative">
        <DashboardHeader
          title="Verification Approvals"
          subtitle="Audit student identity cards in FIFO order, confirm graduation years, hold requests, and message applicants"
        />

        <main className="flex-1 p-4 sm:p-8 max-w-7xl mx-auto w-full space-y-6 pb-28">
          {errorMessage && (
            <div
              role="alert"
              data-testid="admin-verifications-error"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold flex items-start gap-2.5 shadow-sm"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="flex-1">{errorMessage}</div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setErrorMessage("")}
                className="p-1 text-rose-500 hover:text-rose-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {toastMessage && (
            <div
              role="status"
              className="p-4 rounded-2xl bg-[#E6F7F3] border border-[#4B9C93]/30 text-[#0D9488] text-sm font-semibold flex items-center gap-2 shadow-sm"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{toastMessage}</span>
            </div>
          )}

          {/* Metric Counters */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Total Requests</p>
                <h3 className="text-2xl font-extrabold text-gray-900 mt-1">{counts.total}</h3>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-gray-50 text-gray-700 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Pending FIFO</p>
                <h3 className="text-2xl font-extrabold text-amber-600 mt-1">{counts.pending}</h3>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">On Hold</p>
                <h3 className="text-2xl font-extrabold text-orange-600 mt-1">{counts.on_hold}</h3>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center">
                <PauseCircle className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Approved</p>
                <h3 className="text-2xl font-extrabold text-emerald-600 mt-1">{counts.approved}</h3>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm flex items-center justify-between col-span-2 lg:col-span-1">
              <div>
                <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Rejected</p>
                <h3 className="text-2xl font-extrabold text-rose-600 mt-1">{counts.rejected}</h3>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Filter & Table Container */}
          <div className="bg-white rounded-3xl p-4 sm:p-6 border border-gray-100 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-full sm:w-96">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by student name, email, or college..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-gray-200 text-xs sm:text-sm focus:outline-none focus:border-[#4B9C93] bg-gray-50/50"
                />
              </div>

              {/* Status Filter Tabs (including dedicated On Hold filter) */}
              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1">
                {[
                  { id: "pending", label: "Pending" },
                  { id: "on_hold", label: "On Hold" },
                  { id: "approved", label: "Approved" },
                  { id: "rejected", label: "Rejected" },
                  { id: "all", label: "All Requests" },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    data-testid={`filter-tab-${chip.id}`}
                    onClick={() => setStatusFilter(chip.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                      statusFilter === chip.id
                        ? "bg-[#4B9C93] text-white shadow-xs"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {chip.label} ({chip.id === "all" ? counts.total : counts[chip.id] || 0})
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="space-y-3 py-4">
                <div className="h-14 rounded-2xl bg-gray-100 animate-pulse" />
                <div className="h-14 rounded-2xl bg-gray-100 animate-pulse" />
                <div className="h-14 rounded-2xl bg-gray-100 animate-pulse" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-100 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      <th className="py-3 px-3">Applicant & Role</th>
                      <th className="py-3 px-3">Verification Type</th>
                      <th className="py-3 px-3">Institution / Org</th>
                      <th className="py-3 px-3">Grad Year</th>
                      <th className="py-3 px-3">Submitted (FIFO)</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Stage Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 text-xs sm:text-sm">
                    {filteredVerifications.map((item) => {
                      const effective = getEffectiveDraft(item);
                      const isStudent = String(item.role || "").toLowerCase() === "student";
                      const gradMissingForApprove =
                        isStudent && !parseValidGraduationYear(effective.graduationYear);

                      return (
                        <tr
                          key={item.id}
                          data-testid={`verification-row-${item.id}`}
                          className={`hover:bg-gray-50/80 transition-colors group cursor-pointer ${
                            effective.isValidChange ? "bg-teal-50/35" : ""
                          }`}
                          onClick={() => setSelectedId(item.id)}
                        >
                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-2xl bg-teal-50 border border-teal-100 text-[#4B9C93] flex items-center justify-center font-bold shrink-0">
                                {item.role === "company" ? (
                                  <Building2 className="w-5 h-5" />
                                ) : (
                                  <GraduationCap className="w-5 h-5" />
                                )}
                              </div>
                              <div>
                                <span className="font-bold text-gray-900 group-hover:text-[#4B9C93] transition-colors">
                                  {item.applicantName}
                                </span>
                                <p className="text-xs text-gray-500 mt-0.5">{item.applicantEmail}</p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 font-medium text-gray-700">
                            {item.type}
                          </td>

                          <td className="py-3.5 px-3">
                            <span className="text-gray-900 font-semibold">{item.institution || "—"}</span>
                            <p className="text-[11px] text-gray-400">{item.department}</p>
                          </td>

                          <td className="py-3.5 px-3" onClick={(e) => e.stopPropagation()}>
                            {isStudent ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="1900"
                                  max="2200"
                                  aria-label={`Graduation year for ${item.applicantName}`}
                                  value={effective.graduationYear}
                                  placeholder="Year"
                                  onChange={(e) =>
                                    updateDraft(item.id, { graduationYear: e.target.value })
                                  }
                                  className="w-20 rounded-xl border border-gray-200 px-2 py-1 text-xs font-semibold text-gray-900 focus:border-[#4B9C93] focus:outline-none bg-white"
                                />
                                {item.graduationYearVerified && (
                                  <Lock
                                    className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                                    title="Verified & Locked"
                                  />
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400 text-xs">N/A</span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-gray-500 text-xs">
                            {item.submittedDate}
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="flex flex-col gap-1">
                              {effective.status === "approved" && (
                                <span className="inline-flex w-fit items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Approved
                                </span>
                              )}
                              {effective.status === "pending" && (
                                <span className="inline-flex w-fit items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-200">
                                  <Clock className="w-3 h-3" />
                                  Pending
                                </span>
                              )}
                              {effective.status === "on_hold" && (
                                <span className="inline-flex w-fit items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 text-xs font-bold border border-orange-200">
                                  <PauseCircle className="w-3 h-3" />
                                  On Hold
                                </span>
                              )}
                              {effective.status === "rejected" && (
                                <span className="inline-flex w-fit items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200">
                                  <XCircle className="w-3 h-3" />
                                  Rejected
                                </span>
                              )}
                              {effective.isValidChange && (
                                <span className="text-[10px] font-bold text-[#0D9488] uppercase tracking-wider">
                                  Staged (unsaved)
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="Review Student Profile & ID"
                                aria-label={`Inspect ${item.applicantName}`}
                                onClick={() => setSelectedId(item.id)}
                                className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Stage Notification Message"
                                aria-label={`Message ${item.applicantName}`}
                                onClick={() => handleOpenMessageComposer(item)}
                                className={`p-1.5 rounded-lg border cursor-pointer ${
                                  effective.message
                                    ? "border-[#4B9C93] bg-[#E6F7F3] text-[#0D9488]"
                                    : "border-gray-200 text-gray-600 hover:bg-gray-100"
                                }`}
                              >
                                <MessageSquare className="w-4 h-4" />
                              </button>
                              {item.status !== "approved" && (
                                <button
                                  type="button"
                                  title={
                                    gradMissingForApprove
                                      ? "Open or enter graduation year to approve"
                                      : !effective.message.trim()
                                      ? "Enter a Message to Student before staging approval"
                                      : "Stage Approve"
                                  }
                                  aria-label={`Stage approve for ${item.applicantName}`}
                                  onClick={() => stageDecision(item, "approved")}
                                  className={`p-1.5 rounded-lg border cursor-pointer ${
                                    effective.status === "approved"
                                      ? "border-emerald-500 bg-emerald-600 text-white"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  }`}
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Stage On Hold"
                                aria-label={`Stage hold for ${item.applicantName}`}
                                onClick={() => openActionDialog(item, "on_hold")}
                                className={`p-1.5 rounded-lg border cursor-pointer ${
                                  effective.status === "on_hold"
                                    ? "border-orange-500 bg-orange-500 text-white"
                                    : "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100"
                                }`}
                              >
                                <PauseCircle className="w-4 h-4" />
                              </button>
                              {item.status !== "rejected" && (
                                <button
                                  type="button"
                                  title="Stage Reject / Request Changes"
                                  aria-label={`Stage reject for ${item.applicantName}`}
                                  onClick={() => openActionDialog(item, "rejected")}
                                  className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              )}
                              {effective.hasStagedDraft && (
                                <button
                                  type="button"
                                  title="Discard staged changes"
                                  aria-label={`Reset staged changes for ${item.applicantName}`}
                                  onClick={() => clearDraft(item.id)}
                                  className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 cursor-pointer"
                                >
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {filteredVerifications.length === 0 && (
                  <div className="text-center py-12 text-gray-400 text-sm">
                    No verification items match your current filter.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* One-at-a-Time Student Review Modal */}
          {selectedVer && (() => {
            const effective = getEffectiveDraft(selectedVer);
            const isStudent = String(selectedVer.role || "").toLowerCase() === "student";
            const parsedGradYear = parseValidGraduationYear(effective.graduationYear);

            return (
              <div
                data-testid="admin-review-modal"
                className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
              >
                <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-5 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E6F7F3] text-[#0D9488]">
                        {selectedVer.type}
                      </span>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900 mt-2">
                        {selectedVer.applicantName}
                      </h2>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {selectedVer.applicantEmail} · {selectedVer.institution || "No college listed"}
                      </p>
                      {selectedVer.headline && (
                        <p className="text-xs text-gray-600 mt-1">{selectedVer.headline}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="Close review dialog"
                      onClick={() => setSelectedId(null)}
                      className="p-2 rounded-xl text-gray-400 hover:bg-gray-100 cursor-pointer"
                    >
                      <XCircle className="w-6 h-6" />
                    </button>
                  </div>

                  {/* Student Profile & Audit Summary */}
                  <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2 text-xs">
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500">Department / Branch:</span>
                      <span className="font-semibold text-gray-800">{selectedVer.department || "—"}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500">College ID Roll Number / Code:</span>
                      <span className="font-semibold text-gray-800">{selectedVer.collegeIdCode || "—"}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500">Submitted At (FIFO):</span>
                      <span className="font-semibold text-gray-800">{selectedVer.submittedDate}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500">Student-Supplied Graduation Year:</span>
                      <span className="font-bold text-gray-900">
                        {selectedVer.studentSuppliedGraduationYear ?? "Not provided"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500">Applicant Notes:</span>
                      <span className="text-gray-700 text-right max-w-sm">{selectedVer.notes || "—"}</span>
                    </div>
                    {(effective.internalNote || selectedVer.holdReason || selectedVer.rejectionReason) && (
                      <div className="flex justify-between gap-4 pt-1 border-t border-gray-200/70">
                        <span className="text-gray-500 font-semibold">Internal Admin Note (Admins Only):</span>
                        <span className="text-gray-800 font-medium text-right max-w-sm">
                          {effective.internalNote || selectedVer.holdReason || selectedVer.rejectionReason}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Graduation Year Confirmation / Correction Field */}
                  {isStudent && (
                    <div className="rounded-2xl border border-gray-200 p-4 space-y-2 bg-white">
                      <label
                        htmlFor="admin-confirm-grad-year"
                        className="flex items-center justify-between text-xs font-bold text-gray-800"
                      >
                        <span>Confirm or Correct Graduation Year (Required before Approval)</span>
                        {selectedVer.graduationYearVerified && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <Lock className="w-3.5 h-3.5" /> Locked after approval
                          </span>
                        )}
                      </label>
                      <input
                        id="admin-confirm-grad-year"
                        type="number"
                        min="1900"
                        max="2200"
                        value={effective.graduationYear}
                        onChange={(e) =>
                          updateDraft(selectedVer.id, { graduationYear: e.target.value })
                        }
                        placeholder="Enter 4-digit graduation year (e.g. 2027)"
                        className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                      />
                      {parsedGradYear === null && (
                        <p className="text-[11px] font-medium text-amber-700">
                          A valid 4-digit graduation year is required before staging Approval.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Private ID Document Preview */}
                  <div className="border border-gray-200 rounded-2xl overflow-hidden bg-slate-900 text-white p-4 space-y-3">
                    {selectedDocuments.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-700/80">
                        <div className="flex flex-wrap items-center gap-2">
                          {selectedDocuments.map((doc, idx) => {
                            const isActive = idx === activeDocIndex || (selectedDocuments.length === 1 && idx === 0);
                            return (
                              <button
                                key={`${doc.side}-${doc.index}-${idx}`}
                                type="button"
                                data-testid={`admin-doc-tab-${doc.side}-${idx}`}
                                onClick={() => setActiveDocIndex(idx)}
                                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                  isActive
                                    ? "bg-[#4B9C93] text-white"
                                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                                }`}
                              >
                                {doc.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-slate-300 min-w-0">
                          <span className="truncate max-w-[180px]">
                            {activeDoc?.docName || selectedVer.docName}
                          </span>
                          {docPreviewUrl && (
                            <a
                              href={docPreviewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#99F6E4] font-semibold underline whitespace-nowrap"
                            >
                              Open {activeDoc?.label || "Document"}
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col items-center justify-center min-h-[220px] text-center">
                      {docPreviewLoading ? (
                        <p className="text-xs text-slate-300">
                          Loading private {activeDoc?.label ? `${activeDoc.label.toLowerCase()} ` : ""}student ID card...
                        </p>
                      ) : docPreviewUrl ? (
                        (activeDoc?.docMimeType || selectedVer.docMimeType) === "application/pdf" ? (
                          <iframe
                            src={docPreviewUrl}
                            title={`ID Document (${activeDoc?.label || "PDF"}) for ${selectedVer.applicantName}`}
                            className="w-full h-72 rounded-xl bg-white"
                          />
                        ) : (
                          <img
                            src={docPreviewUrl}
                            alt={`ID Document (${activeDoc?.label || "Image"}) for ${selectedVer.applicantName}`}
                            className="max-h-72 rounded-xl object-contain"
                          />
                        )
                      ) : (
                        <>
                          <FileText className="w-10 h-10 text-[#4B9C93] mb-2" />
                          <p className="text-sm font-semibold">
                            {activeDoc?.docName || selectedVer.docName}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {docPreviewError || "No stored private document preview available for this record."}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Student Notification Message */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="review-message-to-student"
                      className="block text-xs font-semibold text-gray-700"
                    >
                      Message to Student Notification
                    </label>
                    <input
                      id="review-message-to-student"
                      data-testid="review-message-to-student"
                      type="text"
                      placeholder="Write message delivered to student notifications (required for Stage Approve)"
                      value={effective.message}
                      onChange={(e) => updateDraft(selectedVer.id, { message: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm focus:outline-none focus:border-[#4B9C93]"
                    />
                    {!effective.message.trim() && (
                      <p className="text-[11px] font-medium text-amber-700">
                        Enter a student notification message to enable Stage Approve. Hold and Reject remain available.
                      </p>
                    )}
                  </div>

                  {/* Stage Decision Buttons (Staged locally only) */}
                  <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => clearDraft(selectedVer.id)}
                      className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Clear Staged Edits
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="stage-hold-btn"
                        onClick={() => openActionDialog(selectedVer, "on_hold")}
                        className="px-4 py-2 rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold cursor-pointer"
                      >
                        Stage Hold
                      </button>
                      <button
                        type="button"
                        data-testid="stage-reject-btn"
                        onClick={() => openActionDialog(selectedVer, "rejected")}
                        className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                      >
                        Stage Reject / Changes
                      </button>
                      <button
                        type="button"
                        data-testid="stage-approve-btn"
                        disabled={(isStudent && parsedGradYear === null) || !effective.message.trim()}
                        onClick={() => {
                          stageDecision(selectedVer, "approved");
                          setSelectedId(null);
                        }}
                        className="px-5 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Stage Approve
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Quick Message Staging Modal */}
          {messageTargetItem && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
              <form
                onSubmit={handleStageMessage}
                className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-gray-900">
                    Message {messageTargetItem.applicantName}
                  </h3>
                  <button
                    type="button"
                    aria-label="Close message composer"
                    onClick={() => setMessageModalId(null)}
                    className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-xs text-gray-500">
                  Delivered directly to the student’s notification inbox when you click Save and Approve.
                </p>
                <textarea
                  rows={4}
                  value={messageDraftText}
                  onChange={(e) => setMessageDraftText(e.target.value)}
                  placeholder="Write verification instructions or feedback for the student..."
                  className="w-full rounded-xl border border-gray-200 p-3 text-sm focus:border-[#4B9C93] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMessageModalId(null)}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold cursor-pointer"
                  >
                    Stage Message
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Hold / Reject Confirmation Dialog */}
          {actionDialog && (
            <div
              className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setActionDialog(null);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setActionDialog(null);
                }
              }}
            >
              <form
                role="dialog"
                aria-modal="true"
                aria-labelledby="hold-reject-dialog-title"
                data-testid="hold-reject-confirm-dialog"
                onSubmit={handleConfirmActionDialog}
                className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        actionDialog.action === "on_hold"
                          ? "bg-orange-50 text-orange-700 border-orange-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {actionDialog.action === "on_hold" ? "Place On Hold" : "Reject / Request Changes"}
                    </span>
                    <h3
                      id="hold-reject-dialog-title"
                      className="text-base font-bold text-gray-900 mt-1.5"
                    >
                      {actionDialog.action === "on_hold"
                        ? `Hold ${actionDialog.applicantName}`
                        : `Reject ${actionDialog.applicantName}`}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close decision dialog"
                    onClick={() => setActionDialog(null)}
                    className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {actionDialog.error && (
                  <p
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                  >
                    {actionDialog.error}
                  </p>
                )}

                <div>
                  <label
                    htmlFor="action-dialog-student-message"
                    className="block text-xs font-semibold text-gray-800 mb-1"
                  >
                    Message to Student{" "}
                    <span className="font-normal text-gray-500">
                      {actionDialog.action === "rejected"
                        ? "(Required — sent as student notification)"
                        : "(Optional — sent as student notification)"}
                    </span>
                  </label>
                  <textarea
                    id="action-dialog-student-message"
                    data-testid="dialog-student-message"
                    rows={3}
                    value={actionDialog.studentMessage}
                    onChange={(e) =>
                      setActionDialog((prev) =>
                        prev ? { ...prev, studentMessage: e.target.value, error: "" } : null
                      )
                    }
                    placeholder={
                      actionDialog.action === "rejected"
                        ? "Explain clearly what the student needs to correct..."
                        : "Optional message to send to the student..."
                    }
                    className="w-full rounded-xl border border-gray-200 p-3 text-xs sm:text-sm focus:border-[#4B9C93] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="action-dialog-internal-note"
                    className="block text-xs font-semibold text-gray-800 mb-1"
                  >
                    Internal Admin Note{" "}
                    <span className="font-normal text-gray-500">
                      (Required — admins only, never shown to students)
                    </span>
                  </label>
                  <textarea
                    id="action-dialog-internal-note"
                    data-testid="dialog-internal-note"
                    rows={3}
                    value={actionDialog.internalNote}
                    onChange={(e) =>
                      setActionDialog((prev) =>
                        prev ? { ...prev, internalNote: e.target.value, error: "" } : null
                      )
                    }
                    placeholder="Record internal verification audit note for administrators..."
                    className="w-full rounded-xl border border-gray-200 p-3 text-xs sm:text-sm focus:border-[#4B9C93] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setActionDialog(null)}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="confirm-action-dialog-btn"
                    className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer shadow-xs ${
                      actionDialog.action === "on_hold"
                        ? "bg-orange-600 hover:bg-orange-700"
                        : "bg-rose-600 hover:bg-rose-700"
                    }`}
                  >
                    {actionDialog.action === "on_hold"
                      ? "Confirm Hold"
                      : "Confirm Reject / Changes"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Prominent Sticky Save & Approve Bar */}
          <div
            data-testid="sticky-save-approve-bar"
            className="sticky bottom-4 z-30 rounded-2xl border border-gray-200 bg-white/95 backdrop-blur-md shadow-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="text-xs sm:text-sm text-gray-700">
              {stagedDecisions.length > 0 ? (
                <span className="font-bold text-[#0F4C45]">
                  {stagedDecisions.length} staged verification change{stagedDecisions.length === 1 ? "" : "s"} ready to save
                </span>
              ) : (
                <span className="text-gray-500">
                  Stage approvals, holds, rejections, graduation years, or student messages before saving.
                </span>
              )}
              {hasInvalidDraft && (
                <p className="text-xs font-semibold text-rose-600 mt-0.5">
                  One or more staged student approvals require a valid 4-digit graduation year.
                </p>
              )}
            </div>

            <button
              type="button"
              id="save-and-approve-btn"
              data-testid="save-and-approve-btn"
              disabled={!canSaveAndApprove}
              onClick={handleSaveAndApprove}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] px-6 py-2.5 text-sm font-bold text-white shadow-md disabled:bg-gray-300 disabled:text-gray-500 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{savingBatch ? "Saving..." : "Save and Approve"}</span>
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
