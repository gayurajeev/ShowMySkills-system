"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  MessageSquare,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import SelectWithOther from "@/components/SelectWithOther";
import {
  ALL_BRANCHES,
  GRADUATION_YEARS,
} from "@/config/academicOptions";
import { authService, peopleService, verificationService } from "@/services/apiClient";
import {
  canStudentSubmitVerification,
  getLatestAdminVerificationMessage,
  getSubmittedVerificationDetails,
  getVerificationStatusMeta,
  mergeStudentIdFileSelection,
  parseValidGraduationYear,
  validateStudentIdSelection,
} from "@/features/verification/verificationUtils.mjs";

const STATUS_BADGE_STYLES = {
  not_submitted: "bg-slate-100 text-slate-700 border-slate-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  on_hold: "bg-orange-50 text-orange-800 border-orange-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function VerificationPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [statusInfo, setStatusInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [institution, setInstitution] = useState("");
  const [collegeOptions, setCollegeOptions] = useState([]);
  const [department, setDepartment] = useState("");
  const [collegeIdCode, setCollegeIdCode] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [selectedPreviews, setSelectedPreviews] = useState([]);
  const [replaceIndex, setReplaceIndex] = useState(null);
  const [uploadModalStep, setUploadModalStep] = useState(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const pdfInputRef = useRef(null);

  const loadVerificationState = useCallback(async () => {
    const [currentUser, verStatusRes, collegesList] = await Promise.all([
      authService.getCurrentUser().catch(() => null),
      verificationService.getMyStatus().catch(() => null),
      peopleService.listColleges().catch(() => []),
    ]);

    if (Array.isArray(collegesList)) {
      setCollegeOptions(
        collegesList.map((item) =>
          typeof item === "string"
            ? { value: item, label: item }
            : {
                value: item.name,
                label: item.shortName ? `${item.name} (${item.shortName})` : item.name,
              }
        )
      );
    }

    if (currentUser) {
      setUser(currentUser);
      setInstitution((prev) => prev || currentUser.college || "");
      setDepartment((prev) => prev || currentUser.branch || currentUser.course || "");
      setCollegeIdCode((prev) => prev || currentUser.collegeId || "");
      setGraduationYear((prev) =>
        prev || (currentUser.graduationYear ? String(currentUser.graduationYear) : "")
      );
    }

    if (verStatusRes?.success && verStatusRes.data) {
      setStatusInfo(verStatusRes.data);
      const latest = verStatusRes.data.latestRequest;
      if (latest) {
        setInstitution((prev) => prev || latest.institution || "");
        setDepartment((prev) => prev || latest.department || "");
        setCollegeIdCode((prev) => prev || latest.collegeIdCode || "");
        if (latest.graduationYear) {
          setGraduationYear((prev) => prev || String(latest.graduationYear));
        }
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    loadVerificationState()
      .catch((err) => {
        if (mounted) setError(err?.message || "Failed to load verification details.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [loadVerificationState]);

  useEffect(() => {
    if (!selectedFiles.length) {
      setSelectedPreviews([]);
      return undefined;
    }

    const validated = validateStudentIdSelection(selectedFiles);
    const createdUrls = [];
    const nextPreviews = validated.items.map((item) => {
      const url = URL.createObjectURL(item.file);
      createdUrls.push(url);
      return {
        ...item,
        url,
        isPdf: item.side === "combined" || item.file.type === "application/pdf",
      };
    });
    setSelectedPreviews(nextPreviews);

    return () => {
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [selectedFiles]);

  const status =
    statusInfo?.status ||
    user?.studentVerificationStatus ||
    "not_submitted";
  const latestRequest = statusInfo?.latestRequest || null;
  const eligibility = statusInfo?.eligibility || user?.studentEligibility || null;
  const canResubmit =
    statusInfo?.canResubmit ?? canStudentSubmitVerification(status, latestRequest);
  const isGradYearLocked = Boolean(
    user?.graduationYearVerified || status === "approved"
  );
  const statusMeta = getVerificationStatusMeta(status);
  const selectionSummary = validateStudentIdSelection(selectedFiles);
  const submittedDetails = getSubmittedVerificationDetails(latestRequest);
  const adminMessage = getLatestAdminVerificationMessage(
    latestRequest,
    statusInfo?.latestAdminMessage || null
  );

  const handleChooseFiles = (fileList) => {
    setError("");
    const incoming = Array.from(fileList || []).filter(Boolean);
    if (incoming.length === 0) return;

    if (incoming.some((file) => file.type === "application/pdf" || file.name?.toLowerCase().endsWith(".pdf"))) {
      if (replaceIndex === 1) {
        setError("A PDF should contain both sides. Choose an image file to add only the back side.");
        return;
      }
      const mergedPdf = mergeStudentIdFileSelection(selectedFiles, incoming, { replaceAll: true });
      if (!mergedPdf.valid) {
        setError(mergedPdf.error);
        return;
      }
      setSelectedFiles(mergedPdf.files);
      setUploadModalStep(null);
      setReplaceIndex(null);
      return;
    }

    const merged = mergeStudentIdFileSelection(selectedFiles, incoming, {
      targetIndex: replaceIndex ?? 0,
      imagesOnly: true,
    });
    if (!merged.valid) {
      setError(merged.error);
      return;
    }
    setSelectedFiles(merged.files);
    setUploadModalStep(merged.files.length === 1 ? "back" : null);
    setReplaceIndex(null);
  };

  const handleChoosePdf = (file) => {
    setError("");
    if (!file) return;
    const merged = mergeStudentIdFileSelection(selectedFiles, [file], {
      replaceAll: true,
    });
    if (!merged.valid) {
      setError(merged.error);
      return;
    }
    setSelectedFiles(merged.files);
    setUploadModalStep(null);
    setReplaceIndex(null);
  };

  const handleCameraCapture = (file) => {
    setError("");
    if (!file) return;

    const merged = mergeStudentIdFileSelection(selectedFiles, [file], {
      targetIndex: replaceIndex ?? 0,
      imagesOnly: true,
    });
    if (!merged.valid) {
      setError(merged.error);
      return;
    }
    setSelectedFiles(merged.files);
    setUploadModalStep(merged.files.length === 1 ? "back" : null);
    setReplaceIndex(null);
  };

  const openUploadModal = (side = "front", index = null) => {
    setError("");
    setReplaceIndex(index ?? (side === "back" ? 1 : null));
    setUploadModalStep("source");
  };

  const startCameraCapture = (side, index = null) => {
    setReplaceIndex(index ?? (side === "back" ? 1 : 0));
    setUploadModalStep(null);
    window.setTimeout(() => cameraInputRef.current?.click(), 0);
  };

  const startFileSelection = (side = "front", index = null) => {
    setReplaceIndex(index ?? (side === "back" ? 1 : 0));
    setUploadModalStep(null);
    window.setTimeout(() => fileInputRef.current?.click(), 0);
  };

  const handleRemoveSelectedFile = (indexToRemove) => {
    setError("");
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSubmitVerification = async (event) => {
    event.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!canResubmit) {
      setError("A verification request cannot be modified in its current status.");
      return;
    }

    if (selectedFiles.length > 0) {
      const check = validateStudentIdSelection(selectedFiles);
      if (!check.valid) {
        setError(check.error);
        return;
      }
    } else if (!latestRequest?.hasDocument && !user?.hasCollegeIdDocument) {
      setError("Upload 1 photo of your student ID (plus optional back) or 1 PDF containing both sides.");
      return;
    }

    const parsedYear = parseValidGraduationYear(graduationYear);
    if (graduationYear && parsedYear === null) {
      setError("Enter a valid four-digit graduation year (1900-2200).");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("type", "College ID Document");
      formData.append("institution", institution.trim());
      formData.append("department", department.trim());
      formData.append("collegeIdCode", collegeIdCode.trim());
      if (!isGradYearLocked && parsedYear !== null) {
        formData.append("graduationYear", String(parsedYear));
      }
      formData.append("notes", notes.trim());
      selectedFiles.forEach((file) => {
        formData.append("files", file);
      });

      const response = await verificationService.submit(formData);
      if (!response?.success) {
        throw new Error(response?.message || "Verification submission failed.");
      }

      setSelectedFiles([]);
      setNotes("");
      setSuccessMsg("Your student ID verification request has been submitted for admin review.");
      await loadVerificationState();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("user-updated"));
      }
    } catch (err) {
      setError(err?.message || "Could not submit your verification request.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusIcon = () => {
    if (status === "approved") return <CheckCircle2 className="w-5 h-5 text-emerald-600" />;
    if (status === "pending") return <Clock className="w-5 h-5 text-amber-600" />;
    if (status === "on_hold") return <PauseCircle className="w-5 h-5 text-orange-600" />;
    if (status === "rejected") return <XCircle className="w-5 h-5 text-rose-600" />;
    return <ShieldCheck className="w-5 h-5 text-slate-600" />;
  };

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen min-w-0 overflow-x-hidden">
        <DashboardHeader
          title="Verification Centre"
          subtitle="Verify your student identity card to unlock full internship discovery and applications"
        />

        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => router.push("/profile")}
                className="text-xs sm:text-sm font-semibold text-[#4B9C93] hover:text-[#3d867e] cursor-pointer"
              >
                ← Back to Profile
              </button>
              <Link
                href="/student/internships"
                className="text-xs sm:text-sm font-semibold text-gray-600 hover:text-gray-900"
              >
                Browse Internships
              </Link>
            </div>

            {error && (
              <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {eligibility?.graduationExpired && (
              <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
                <div>
                  <p className="font-bold">Graduation Eligibility Ended</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {eligibility.blockMessage}
                  </p>
                  <Link
                    href="/help"
                    className="mt-2 inline-block text-xs font-bold text-amber-900 underline"
                  >
                    Contact Support / Request Admin Review
                  </Link>
                </div>
              </div>
            )}

            {loading ? (
              <div className="space-y-4">
                <div className="h-32 bg-white rounded-2xl animate-pulse border border-gray-100" />
                <div className="h-64 bg-white rounded-2xl animate-pulse border border-gray-100" />
              </div>
            ) : !user ? (
              <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-sm text-gray-600">
                Please sign in to submit and track your student verification.
              </div>
            ) : (
              <>
                {/* Current Verification Status Card */}
                <section
                  data-testid="student-verification-status-card"
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-slate-50 border border-gray-100 flex items-center justify-center shrink-0">
                        {renderStatusIcon()}
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-gray-900">
                          Student Identity Status
                        </h2>
                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                          {statusMeta.description}
                        </p>
                      </div>
                    </div>

                    <span
                      data-testid="verification-status-badge"
                      className={`inline-flex items-center w-fit px-3.5 py-1.5 rounded-full text-xs font-bold border ${
                        STATUS_BADGE_STYLES[status] || STATUS_BADGE_STYLES.not_submitted
                      }`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  {latestRequest && submittedDetails.length > 0 && (
                    <dl
                      data-testid="submitted-verification-details"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-gray-50 border border-gray-100 p-4 text-xs"
                    >
                      {submittedDetails.map((entry) => (
                        <div
                          key={entry.key}
                          className={entry.key === "notes" ? "sm:col-span-2" : ""}
                        >
                          <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                            {entry.label}
                          </dt>
                          <dd className="mt-0.5 font-semibold text-gray-900 flex flex-wrap items-center gap-2 break-words">
                            <span>{entry.value}</span>
                            {entry.isGradYear && isGradYearLocked && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <Lock className="w-3 h-3" /> Admin Verified
                              </span>
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {status === "rejected" && adminMessage?.message ? (
                    <div
                      data-testid="verification-admin-message"
                      role="alert"
                      className="rounded-xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950 space-y-1.5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-900">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>Message from the verification team</span>
                        </span>
                        {adminMessage?.timestamp && (
                          <span className="text-[11px] text-rose-700">
                            {new Date(adminMessage.timestamp).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-medium leading-relaxed">
                        {adminMessage.message}
                      </p>
                    </div>
                  ) : adminMessage?.message ? (
                    <div
                      data-testid="verification-admin-message"
                      role="status"
                      className="rounded-xl border border-[#4B9C93]/40 bg-[#E6F7F3] p-4 text-[#0F4C45] space-y-1.5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                          <MessageSquare className="w-4 h-4 text-[#0D9488] shrink-0" />
                          <span>Message from the verification team</span>
                        </span>
                        {adminMessage.timestamp && (
                          <span className="text-[11px] text-[#0F4C45]/75">
                            {new Date(adminMessage.timestamp).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-medium leading-relaxed">
                        {adminMessage.message}
                      </p>
                    </div>
                  ) : null}
                </section>

                {/* Submission / Resubmission Form */}
                {canResubmit && (
                  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                    <h3 className="text-base font-bold text-gray-900">
                      {latestRequest ? "Resubmit Student ID Verification" : "Submit Student ID Card"}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 mb-5">
                      Upload a clear photo of the front of your student ID. Add the back as a second image if needed, or upload one PDF showing both sides (JPG, PNG, WebP, or PDF up to 5 MB each). ID documents remain strictly private to you and administrators.
                    </p>

                    <form onSubmit={handleSubmitVerification} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="verify-institution" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            College / University
                          </label>
                          <SelectWithOther
                            id="verify-institution"
                            options={collegeOptions}
                            value={institution}
                            onChange={setInstitution}
                            maxLength={160}
                            placeholder="Select your college / university"
                            otherLabel="+ Add College"
                            otherPlaceholder="Enter your college / university name"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label htmlFor="verify-department" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Department / Branch
                          </label>
                          <SelectWithOther
                            id="verify-department"
                            options={ALL_BRANCHES}
                            value={department}
                            onChange={setDepartment}
                            maxLength={120}
                            placeholder="Select your department / branch"
                            otherPlaceholder="Enter your department / branch"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label htmlFor="verify-college-id-code" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            College ID Roll Number / Code (Optional)
                          </label>
                          <input
                            id="verify-college-id-code"
                            data-testid="verify-college-id-code"
                            type="text"
                            maxLength={80}
                            value={collegeIdCode}
                            onChange={(e) => setCollegeIdCode(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                            placeholder="e.g. UNI-2022-CS-042"
                          />
                        </div>

                        <div>
                          <label htmlFor="verify-grad-year" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Graduation Year
                          </label>
                          <SelectWithOther
                            id="verify-grad-year"
                            options={GRADUATION_YEARS}
                            value={graduationYear}
                            onChange={setGraduationYear}
                            inputType="number"
                            min="1900"
                            max="2200"
                            disabled={isGradYearLocked}
                            placeholder="Select graduation year"
                            otherPlaceholder="Enter graduation year (e.g. 2027)"
                            className={`w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none ${
                              isGradYearLocked ? "bg-gray-100 text-gray-500 cursor-not-allowed" : ""
                            }`}
                          />
                          {isGradYearLocked && (
                            <p className="mt-1 text-[11px] text-emerald-700 font-medium">
                              Verified by administrator and locked.
                            </p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="verify-notes" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Additional Note (Optional)
                          </label>
                          <input
                            id="verify-notes"
                            type="text"
                            maxLength={400}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                            placeholder="e.g. Valid through May 2027"
                          />
                          <p className="mt-1 text-[11px] text-gray-500">
                            Optional note for the verification team.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <p className="block text-xs font-semibold text-gray-700">
                          Student ID Card — 1 PDF (both sides) or up to 2 images (JPG, PNG, WebP), max 5 MB each
                        </p>

                        <input
                          ref={fileInputRef}
                          id="student-id-upload-input"
                          data-testid="student-id-upload-input"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                          onChange={(e) => {
                            handleChooseFiles(e.target.files);
                            e.target.value = "";
                          }}
                          className="sr-only"
                        />
                        <input
                          ref={cameraInputRef}
                          id="student-id-camera-input"
                          data-testid="student-id-camera-input"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          onChange={(e) => {
                            handleCameraCapture(e.target.files?.[0] || null);
                            e.target.value = "";
                          }}
                          className="sr-only"
                        />
                        <input
                          ref={pdfInputRef}
                          id="student-id-pdf-input"
                          data-testid="student-id-pdf-input"
                          type="file"
                          accept="application/pdf,.pdf"
                          onChange={(e) => {
                            handleChoosePdf(e.target.files?.[0] || null);
                            e.target.value = "";
                          }}
                          className="sr-only"
                        />

                        <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50/70 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3">
                            <div>
                              <p className="text-sm font-semibold text-gray-800">Student ID</p>
                              <p className="mt-0.5 text-xs text-gray-500">
                                Upload a PDF or clear image. Add a second image for the back if needed.
                              </p>
                            </div>
                            {selectedFiles.length === 0 ? (
                              <button
                                type="button"
                                data-testid="upload-id"
                                onClick={openUploadModal}
                                className="inline-flex items-center gap-2 rounded-lg bg-[#4B9C93] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#3d867e] cursor-pointer"
                              >
                                <Upload className="w-4 h-4" /> Upload ID
                              </button>
                            ) : selectionSummary.mode === "images" && selectedFiles.length === 1 ? (
                              <button
                                type="button"
                                data-testid="add-back-id"
                                onClick={() => setUploadModalStep("back")}
                                className="inline-flex items-center gap-2 rounded-lg border border-[#4B9C93]/30 bg-[#E6F7F3] px-3 py-2.5 text-xs font-semibold text-[#0F4C45] hover:bg-[#d3f2ea] cursor-pointer"
                              >
                                <Plus className="w-4 h-4" /> Add back of ID (Optional)
                              </button>
                            ) : null}
                          </div>

                          {selectedPreviews.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              {selectedPreviews.map((item, idx) => (
                                <div
                                  key={`${item.side}-${item.file.name}-${idx}`}
                                  data-testid={`selected-id-preview-${item.side}`}
                                  className="rounded-xl border border-gray-200 bg-white p-3 space-y-2.5 shadow-2xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E6F7F3] text-[#0F4C45] border border-[#4B9C93]/20">
                                      {item.label}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (item.isPdf) {
                                            pdfInputRef.current?.click();
                                          } else {
                                            openUploadModal(item.side, idx);
                                          }
                                        }}
                                        aria-label={`Replace ${item.label}`}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-gray-200 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                                      >
                                        <RefreshCw className="w-3 h-3" />
                                        <span>Replace</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveSelectedFile(idx)}
                                        aria-label={`Remove ${item.label}`}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Remove</span>
                                      </button>
                                    </div>
                                  </div>

                                  {item.isPdf ? (
                                    <div className="rounded-lg border border-gray-100 bg-gray-50 p-2 space-y-2">
                                      <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 truncate">
                                        <FileText className="w-4 h-4 text-[#4B9C93] shrink-0" />
                                        <span className="truncate">{item.file.name}</span>
                                      </div>
                                      <iframe
                                        src={item.url}
                                        title={`${item.label} preview`}
                                        className="w-full h-40 rounded-md bg-white border border-gray-200"
                                      />
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <div className="rounded-lg border border-gray-100 bg-slate-900/95 p-1.5 flex items-center justify-center">
                                        <img
                                          src={item.url}
                                          alt={`${item.label} preview`}
                                          className="max-h-40 rounded-md object-contain"
                                        />
                                      </div>
                                      <p className="text-[11px] text-gray-500 truncate">{item.file.name}</p>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-gray-500">
                              {latestRequest?.hasDocument
                                ? "Leave blank to keep your existing ID document, or replace it with a PDF or ID photo."
                                : "No ID selected. Upload one PDF showing both sides, or one or two separate ID photos."}
                            </p>
                          )}
                        </div>
                      </div>

                      {uploadModalStep && (
                        <div
                          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]"
                          onMouseDown={(event) => {
                            if (event.target === event.currentTarget) setUploadModalStep(null);
                          }}
                        >
                          <section
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="student-id-upload-dialog-title"
                            className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"
                          >
                            <button
                              type="button"
                              aria-label="Close ID upload options"
                              onClick={() => setUploadModalStep(null)}
                              className="absolute right-3 top-3 rounded-full p-2 text-gray-500 hover:bg-gray-100"
                            >
                              <XCircle className="h-5 w-5" />
                            </button>
                            <h3 id="student-id-upload-dialog-title" className="pr-8 text-lg font-bold text-gray-900">
                              {uploadModalStep === "source" ? "Upload your student ID" : "Add the back of your ID?"}
                            </h3>
                            <p className="mt-2 text-sm leading-6 text-gray-600">
                              {uploadModalStep === "source"
                                ? "Choose a PDF showing both sides, an ID image, or take a photo with your camera."
                                : "If your student ID has a back side, you can add it now. This is optional."}
                            </p>
                            <div className="mt-5 grid gap-2">
                              {uploadModalStep === "source" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startFileSelection(replaceIndex === 1 ? "back" : "front", replaceIndex)}
                                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                                  >
                                    <Upload className="h-4 w-4 text-[#4B9C93]" /> Upload file
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startCameraCapture(replaceIndex === 1 ? "back" : "front", replaceIndex)}
                                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4B9C93] px-4 py-3 text-sm font-semibold text-white hover:bg-[#3d867e]"
                                  >
                                    <Camera className="h-4 w-4" /> Use camera
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startFileSelection("back", 1)}
                                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                                  >
                                    <Upload className="h-4 w-4 text-[#4B9C93]" /> Upload back image
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startCameraCapture("back", 1)}
                                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4B9C93] px-4 py-3 text-sm font-semibold text-white hover:bg-[#3d867e]"
                                  >
                                    <Camera className="h-4 w-4" /> Take photo of back
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setUploadModalStep(null)}
                                    className="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                                  >
                                    No back / Continue
                                  </button>
                                </>
                              )}
                            </div>
                          </section>
                        </div>
                      )}

                      <div className="flex justify-end pt-2">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center gap-2 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] px-6 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {submitting
                              ? "Submitting..."
                              : latestRequest
                              ? "Resubmit Verification"
                              : "Submit Verification Request"}
                          </span>
                        </button>
                      </div>
                    </form>
                  </section>
                )}

                {/* Verification Audit Timeline */}
                {Array.isArray(latestRequest?.auditHistory) && latestRequest.auditHistory.length > 0 && (
                  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                    <h3 className="text-sm font-bold text-gray-900 mb-3">
                      Verification History
                    </h3>
                    <div className="space-y-2.5">
                      {[...latestRequest.auditHistory].reverse().map((entry, idx) => {
                        const action = String(entry.action || "").toLowerCase();
                        const isSubmission = action === "submitted" || action === "submission";

                        return (
                          <div
                            key={`${entry.action}-${idx}`}
                            className="flex items-start justify-between gap-3 rounded-xl bg-gray-50 border border-gray-100 px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-gray-900 capitalize">
                                {action.replace(/_/g, " ")}
                              </p>
                              {entry.note && !isSubmission && (
                                <p className="text-gray-600 mt-0.5">{entry.note}</p>
                              )}
                            </div>
                            <span className="text-[11px] text-gray-400 whitespace-nowrap">
                              {entry.timestamp ? new Date(entry.timestamp).toLocaleDateString() : ""}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
