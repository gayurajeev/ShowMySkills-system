"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  X,
  Check,
  CheckCircle2,
  AlertCircle,
  User,
  HelpCircle,
  ClipboardCheck,
  FileText,
  Upload,
  ArrowLeft,
  ArrowRight,
  Loader2,
  ExternalLink,
  Edit3,
  Briefcase,
} from "lucide-react";
import {
  authService,
  internshipService,
  uploadService,
} from "@/services/apiClient";
import { evaluateStudentApplicationRequirements } from "@/features/profile/profileUtils.mjs";
import {
  applyReplacementResumeToBasicDetails,
  getApplicationSteps,
  getCompanyLogoAltText,
  getResumeDisplayName,
  prefillBasicDetailsFromUser,
  resolveCompanyLogoUrl,
  resolveInitialPortalResume,
  shouldShowCompanyLogo,
  validateBasicDetailsStep,
  validateCompanyQuestionsStep,
  validateResumeFile,
  buildApplyPayload,
} from "@/features/applications/applicationQuestionsHelper.mjs";
import {
  getCompanyProfileUrl,
  resolveKnownCompanyLogo,
} from "@/lib/internshipDeck";

const STEP_ICON_MAP = {
  basic: User,
  questions: HelpCircle,
  review: ClipboardCheck,
};

export default function StudentApplicationPortal({
  internship,
  isOpen,
  onClose,
  onSubmitted,
}) {
  const fileInputRef = useRef(null);

  const [step, setStep] = useState("basic");
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [studentRoleError, setStudentRoleError] = useState("");
  const [applicationGateError, setApplicationGateError] = useState(null);

  const [basicDetails, setBasicDetails] = useState({
    name: "",
    college: "",
    email: "",
    resumeUrl: "",
    resumeName: "",
    resumeSource: "",
    githubUrl: "",
    linkedinUrl: "",
    portfolioUrl: "",
  });
  const [legacyProfileResume, setLegacyProfileResume] = useState(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeUploadError, setResumeUploadError] = useState("");

  const [answersMap, setAnswersMap] = useState({});
  const [notes, setNotes] = useState("");

  const [stepErrors, setStepErrors] = useState({});
  const [explicitConfirm, setExplicitConfirm] = useState(false);
  const [companyLogoError, setCompanyLogoError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submittedRecord, setSubmittedRecord] = useState(null);

  const companyLogoUrl = resolveKnownCompanyLogo(
    resolveCompanyLogoUrl(internship),
    internship?.company,
    internship?.companyUsername
  );
  const companyProfileUrl =
    internship?.companyProfileUrl ||
    getCompanyProfileUrl(internship?.company, internship?.companyUsername);
  const isDarkCompanyLogo = /\/XyphXlogo\.png(\?.*)?$/i.test(companyLogoUrl);
  const showCompanyLogo = shouldShowCompanyLogo(companyLogoUrl, companyLogoError);

  const questions = Array.isArray(internship?.applicationQuestions)
    ? [...internship.applicationQuestions].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0)
      )
    : [];
  const hasQuestions = questions.length > 0;
  const activeSteps = getApplicationSteps(questions);
  const currentStepIndex = Math.max(
    0,
    activeSteps.findIndex((s) => s.id === step)
  );

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setStep("basic");
    setStepErrors({});
    setSubmitError("");
    setResumeUploadError("");
    setExplicitConfirm(false);
    setCompanyLogoError(false);
    setSubmittedRecord(null);
    setAnswersMap({});
    setNotes("");
    setStudentRoleError("");
    setApplicationGateError(null);
    setLoadingProfile(true);

    authService
      .getCurrentUser()
      .then((user) => {
        if (!isMounted) return;
        if (!user) {
          setStudentRoleError("Please sign in with a student account to apply.");
          setLoadingProfile(false);
          return;
        }
        if (user.role && user.role !== "student") {
          setStudentRoleError(
            `Only student accounts can submit internship applications (signed in as ${user.role}).`
          );
          setLoadingProfile(false);
          return;
        }
        const requirements = evaluateStudentApplicationRequirements(user);
        if (!requirements.canApply) {
          setApplicationGateError(requirements);
          setLoadingProfile(false);
          return;
        }
        setBasicDetails(prefillBasicDetailsFromUser(user));
        setLegacyProfileResume(resolveInitialPortalResume(user).legacyProfileResume);
        setLoadingProfile(false);
      })
      .catch(() => {
        if (isMounted) {
          setStudentRoleError("Unable to load your student profile. Please sign in and retry.");
          setLoadingProfile(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, internship?._id, internship?.id, companyLogoUrl]);

  if (!isOpen) return null;

  const handleResumeFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validation = validateResumeFile(file);
    if (!validation.isValid) {
      setResumeUploadError(validation.error);
      return;
    }

    setResumeUploadError("");
    setUploadingResume(true);
    try {
      const res = await uploadService.uploadResume(file, { scope: "application" });
      const url = res?.data?.url || res?.url;
      if (!url) {
        throw new Error("Resume upload completed without returning a file URL.");
      }

      const uploadedName = res?.data?.originalName || file.name || getResumeDisplayName(url);
      setStepErrors((prev) => ({ ...prev, resumeUrl: "" }));
      setBasicDetails((prev) =>
        applyReplacementResumeToBasicDetails(prev, {
          url,
          originalName: uploadedName,
        })
      );
    } catch (err) {
      setResumeUploadError(err?.message || "Failed to upload resume. Please try again.");
    } finally {
      setUploadingResume(false);
    }
  };

  const handleContinueFromStep1 = () => {
    const { errors, isValid } = validateBasicDetailsStep(basicDetails, {
      requireResume: true,
    });
    if (!isValid) {
      setStepErrors(errors);
      return;
    }
    setStepErrors({});
    setStep(hasQuestions ? "questions" : "review");
  };

  const handleContinueFromStep2 = () => {
    const { errors, isValid } = validateCompanyQuestionsStep(questions, answersMap);
    if (!isValid) {
      setStepErrors(errors);
      return;
    }
    setStepErrors({});
    setStep("review");
  };

  const handleSubmitApplication = async () => {
    if (applicationGateError) {
      setSubmitError(applicationGateError.message);
      return;
    }
    if (!explicitConfirm) {
      setSubmitError("Please confirm your details before submitting your application.");
      return;
    }

    const internshipId = internship?._id || internship?.id;
    if (!internshipId) return;

    setSubmitError("");
    setSubmitting(true);
    try {
      const payload = buildApplyPayload({
        internshipId,
        basicDetails,
        questions,
        answersMap,
        notes,
      });

      const res = await internshipService.apply(internshipId, payload);
      const created = res?.data || res;
      setSubmittedRecord(created);
      if (typeof onSubmitted === "function") {
        onSubmitted(created);
      }
    } catch (err) {
      setSubmitError(err?.message || "Failed to submit application. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="application-portal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 border-b border-slate-100 flex items-start justify-between gap-4 bg-[#F7F9F9]">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E6F7F3] text-[#2b8a78] text-[11px] font-bold mb-1">
              <Briefcase className="w-3 h-3" />
              <span>Internship Application Portal</span>
            </div>
            <h2
              id="application-portal-title"
              className="text-base sm:text-lg font-extrabold text-slate-900 truncate"
            >
              {internship?.role || "Internship Role"}
            </h2>
            <Link
              href={companyProfileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 mt-0.5 min-w-0 w-fit group"
            >
              {showCompanyLogo && (
                <img
                  src={companyLogoUrl}
                  alt={getCompanyLogoAltText(internship?.company)}
                  onError={() => setCompanyLogoError(true)}
                  className={`w-5 h-5 rounded-md object-contain border border-slate-200 shrink-0 ${
                    isDarkCompanyLogo ? "bg-black p-0.5" : "bg-white"
                  }`}
                />
              )}
              <p className="text-xs font-medium text-slate-500 group-hover:text-[#4B9C93] group-hover:underline truncate">
                {internship?.company || "Partner Company"}
              </p>
            </Link>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close application portal"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        {!submittedRecord && !studentRoleError && !applicationGateError && (
          <nav
            aria-label="Application progress"
            className="px-4 py-3 sm:px-6 border-b border-slate-100 bg-white"
          >
            <ol className={`grid gap-2 ${hasQuestions ? "grid-cols-3" : "grid-cols-2"}`}>
              {activeSteps.map((s, idx) => {
                const Icon = STEP_ICON_MAP[s.id] || User;
                const isActive = step === s.id;
                const isCompleted = currentStepIndex > idx;
                return (
                  <li
                    key={s.id}
                    aria-current={isActive ? "step" : undefined}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs transition-all ${
                      isActive
                        ? "border-[#4B9C93] bg-[#E6F7F3]/70 text-[#1F5D56] font-bold"
                        : isCompleted
                        ? "border-emerald-200 bg-emerald-50/70 text-emerald-700 font-semibold"
                        : "border-slate-100 bg-slate-50 text-slate-400 font-medium"
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                        isActive
                          ? "bg-[#4B9C93] text-white"
                          : isCompleted
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {isCompleted ? <Check className="w-3 h-3" /> : s.stepNumber}
                    </span>
                    <Icon className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
                    <span className="truncate">{s.title}</span>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {loadingProfile ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#4B9C93]" />
              <span>Loading your application profile...</span>
            </div>
          ) : studentRoleError ? (
            <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold">Student Account Required</h3>
                  <p className="text-xs text-amber-800 mt-1">{studentRoleError}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Link
                  href="/login"
                  className="px-4 py-2 rounded-xl bg-[#4B9C93] text-white text-xs font-bold hover:bg-[#3d867e]"
                >
                  Sign In as Student
                </Link>
              </div>
            </div>
          ) : applicationGateError ? (
            <div
              data-testid="portal-application-requirements-gate"
              className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold">Application Requirements Not Met</h3>
                  <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                    {applicationGateError.message}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!applicationGateError.verificationApproved && (
                  <Link
                    href="/verification"
                    className="px-4 py-2 rounded-xl bg-[#4B9C93] text-white text-xs font-bold hover:bg-[#3d867e]"
                  >
                    Verify Student Profile
                  </Link>
                )}
                {!applicationGateError.profileComplete && (
                  <Link
                    href="/settings"
                    className="px-4 py-2 rounded-xl border border-amber-300 bg-white text-amber-900 text-xs font-bold hover:bg-amber-100"
                  >
                    Complete Profile ({applicationGateError.completionPercentage}%)
                  </Link>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : submittedRecord ? (
            /* ──── SUCCESS STATE ──── */
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-extrabold text-slate-900">
                  Application Submitted!
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                  Your application for <strong>{internship?.role}</strong> at{" "}
                  <strong>{internship?.company}</strong> has been received.
                </p>
              </div>

              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 max-w-md mx-auto text-left text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Applicant</span>
                  <span className="font-semibold text-slate-900">{basicDetails.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Submitted Resume</span>
                  <span className="font-semibold text-[#2b8a78] truncate max-w-[200px]">
                    {basicDetails.resumeName || getResumeDisplayName(basicDetails.resumeUrl)}
                  </span>
                </div>
                {hasQuestions && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Questions Answered</span>
                    <span className="font-semibold text-slate-900">
                      {Object.values(answersMap).filter((v) => String(v || "").trim()).length} /{" "}
                      {questions.length}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  href="/student/applications"
                  className="px-5 py-2.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs sm:text-sm font-bold shadow-xs inline-flex items-center gap-2 transition-colors"
                >
                  <FileText className="w-4 h-4" />
                  <span>View in My Applications</span>
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Back to Posting
                </button>
              </div>
            </div>
          ) : step === "basic" ? (
            /* ──── STEP 1: BASIC DETAILS ──── */
            <div className="space-y-5">
              <div className="p-3.5 rounded-xl bg-[#E6F7F3]/70 border border-[#4B9C93]/25 text-xs text-[#1F5D56]">
                Prefilled from your profile. Edits made here apply only to this application and will not change your saved profile.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="apply-basic-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="apply-basic-name"
                    type="text"
                    value={basicDetails.name}
                    onChange={(e) => {
                      setBasicDetails((prev) => ({ ...prev, name: e.target.value }));
                      if (stepErrors.name) setStepErrors((prev) => ({ ...prev, name: "" }));
                    }}
                    placeholder="Enter your full name"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] ${
                      stepErrors.name ? "border-rose-400 bg-rose-50/30" : "border-slate-200 bg-white"
                    }`}
                  />
                  {stepErrors.name && (
                    <p role="alert" className="text-[11px] text-rose-600 mt-1 font-medium">
                      {stepErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="apply-basic-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="apply-basic-email"
                    type="email"
                    value={basicDetails.email}
                    onChange={(e) => {
                      setBasicDetails((prev) => ({ ...prev, email: e.target.value }));
                      if (stepErrors.email) setStepErrors((prev) => ({ ...prev, email: "" }));
                    }}
                    placeholder="you@university.edu"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] ${
                      stepErrors.email ? "border-rose-400 bg-rose-50/30" : "border-slate-200 bg-white"
                    }`}
                  />
                  {stepErrors.email && (
                    <p role="alert" className="text-[11px] text-rose-600 mt-1 font-medium">
                      {stepErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="apply-basic-college"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  College / University <span className="text-rose-500">*</span>
                </label>
                <input
                  id="apply-basic-college"
                  type="text"
                  value={basicDetails.college}
                  onChange={(e) => {
                    setBasicDetails((prev) => ({ ...prev, college: e.target.value }));
                    if (stepErrors.college) setStepErrors((prev) => ({ ...prev, college: "" }));
                  }}
                  placeholder="Enter your college or university"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] ${
                    stepErrors.college ? "border-rose-400 bg-rose-50/30" : "border-slate-200 bg-white"
                  }`}
                />
                {stepErrors.college && (
                  <p role="alert" className="text-[11px] text-rose-600 mt-1 font-medium">
                    {stepErrors.college}
                  </p>
                )}
              </div>

              {/* Optional Profile Links */}
              <div className="pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="apply-basic-github"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      GitHub URL
                    </label>
                    <input
                      id="apply-basic-github"
                      type="url"
                      value={basicDetails.githubUrl}
                      onChange={(e) => {
                        setBasicDetails((prev) => ({ ...prev, githubUrl: e.target.value }));
                        if (stepErrors.githubUrl) setStepErrors((prev) => ({ ...prev, githubUrl: "" }));
                      }}
                      placeholder="https://github.com/username"
                      className={`w-full px-3 py-2 rounded-xl border text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] ${
                        stepErrors.githubUrl ? "border-rose-400 bg-rose-50/30" : "border-slate-200 bg-white"
                      }`}
                    />
                    {stepErrors.githubUrl && (
                      <p role="alert" className="text-[11px] text-rose-600 mt-1 font-medium">
                        {stepErrors.githubUrl}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="apply-basic-linkedin"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      LinkedIn URL
                    </label>
                    <input
                      id="apply-basic-linkedin"
                      type="url"
                      value={basicDetails.linkedinUrl}
                      onChange={(e) => {
                        setBasicDetails((prev) => ({ ...prev, linkedinUrl: e.target.value }));
                        if (stepErrors.linkedinUrl) setStepErrors((prev) => ({ ...prev, linkedinUrl: "" }));
                      }}
                      placeholder="https://linkedin.com/in/username"
                      className={`w-full px-3 py-2 rounded-xl border text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] ${
                        stepErrors.linkedinUrl ? "border-rose-400 bg-rose-50/30" : "border-slate-200 bg-white"
                      }`}
                    />
                    {stepErrors.linkedinUrl && (
                      <p role="alert" className="text-[11px] text-rose-600 mt-1 font-medium">
                        {stepErrors.linkedinUrl}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="apply-basic-portfolio"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Portfolio URL
                    </label>
                    <input
                      id="apply-basic-portfolio"
                      type="url"
                      value={basicDetails.portfolioUrl}
                      onChange={(e) => {
                        setBasicDetails((prev) => ({ ...prev, portfolioUrl: e.target.value }));
                        if (stepErrors.portfolioUrl) setStepErrors((prev) => ({ ...prev, portfolioUrl: "" }));
                      }}
                      placeholder="https://yourportfolio.dev"
                      className={`w-full px-3 py-2 rounded-xl border text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] ${
                        stepErrors.portfolioUrl ? "border-rose-400 bg-rose-50/30" : "border-slate-200 bg-white"
                      }`}
                    />
                    {stepErrors.portfolioUrl && (
                      <p role="alert" className="text-[11px] text-rose-600 mt-1 font-medium">
                        {stepErrors.portfolioUrl}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Single Active Resume & Application-Scoped Replacement */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                    Resume <span className="text-rose-500">*</span>
                  </h3>

                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                    <span className="text-[11px] font-medium text-slate-500">
                      PDF only • Max 5 MB
                    </span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleResumeFileUpload}
                      className="sr-only"
                      aria-label="Upload PDF resume for this application"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingResume}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#4B9C93] text-[#2b8a78] hover:bg-[#E6F7F3] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {uploadingResume ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {uploadingResume
                          ? "Uploading..."
                          : basicDetails.resumeUrl
                          ? "Replace / Upload PDF"
                          : "Upload PDF"}
                      </span>
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  This replacement is for this application only; your profile resume will remain unchanged.
                </p>

                {resumeUploadError && (
                  <p role="alert" className="text-xs text-rose-600 font-medium">
                    {resumeUploadError}
                  </p>
                )}

                {basicDetails.resumeUrl ? (
                  <div className="p-3 rounded-xl border border-[#4B9C93] bg-[#E6F7F3]/50 ring-1 ring-[#4B9C93]/30 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-[#4B9C93] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {basicDetails.resumeName || getResumeDisplayName(basicDetails.resumeUrl)}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#4B9C93] text-white shrink-0">
                            Selected
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {basicDetails.resumeSource || "Saved Profile Resume"}
                        </div>
                      </div>
                    </div>

                    <a
                      href={basicDetails.resumeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-[#4B9C93] hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : legacyProfileResume ? (
                  <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {legacyProfileResume.name}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                            Legacy Non-PDF
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Saved profile file is not a PDF. It remains on your profile, but you must upload a PDF above for this application.
                        </div>
                      </div>
                    </div>

                    {legacyProfileResume.url && (
                      <a
                        href={legacyProfileResume.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-[#4B9C93] hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>View</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-500">
                    No saved PDF resume found yet. Upload a PDF file (max 5 MB) above to attach to this application.
                  </div>
                )}

                {stepErrors.resumeUrl && (
                  <p role="alert" className="text-[11px] text-rose-600 font-medium">
                    {stepErrors.resumeUrl}
                  </p>
                )}
              </div>
            </div>
          ) : step === "questions" && hasQuestions ? (
            /* ──── STEP 2: COMPANY QUESTIONS ──── */
            <div className="space-y-4">
              <div className="space-y-4">
                  <div className="text-xs text-slate-500">
                    Answer the screening questions configured for this posting. Required questions are marked with{" "}
                    <span className="text-rose-500 font-bold">*</span>.
                  </div>

                  {questions.map((q, idx) => {
                    const ans = answersMap[q.id] ?? "";
                    const errMsg = stepErrors[q.id];

                    return (
                      <div
                        key={q.id}
                        className={`p-4 rounded-2xl border ${
                          errMsg ? "border-rose-300 bg-rose-50/20" : "border-slate-200 bg-white"
                        } space-y-2.5`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label
                            htmlFor={`question-input-${q.id}`}
                            className="text-xs sm:text-sm font-bold text-slate-900"
                          >
                            {idx + 1}. {q.prompt}{" "}
                            {q.required && <span className="text-rose-500">*</span>}
                          </label>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                              q.required
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {q.required ? "Required" : "Optional"}
                          </span>
                        </div>

                        {q.type === "short_text" && (
                          <input
                            id={`question-input-${q.id}`}
                            type="text"
                            maxLength={500}
                            value={ans}
                            onChange={(e) => {
                              setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }));
                              if (errMsg) setStepErrors((prev) => ({ ...prev, [q.id]: "" }));
                            }}
                            placeholder="Write your short answer..."
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] focus:bg-white"
                          />
                        )}

                        {q.type === "long_text" && (
                          <textarea
                            id={`question-input-${q.id}`}
                            rows={4}
                            maxLength={4000}
                            value={ans}
                            onChange={(e) => {
                              setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }));
                              if (errMsg) setStepErrors((prev) => ({ ...prev, [q.id]: "" }));
                            }}
                            placeholder="Write your detailed response..."
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] focus:bg-white"
                          />
                        )}

                        {q.type === "yes_no" && (
                          <div
                            id={`question-input-${q.id}`}
                            role="radiogroup"
                            aria-label={q.prompt}
                            className="flex items-center gap-3"
                          >
                            {[
                              { value: "yes", label: "Yes" },
                              { value: "no", label: "No" },
                            ].map((choice) => {
                              const checked = ans.toLowerCase() === choice.value;
                              return (
                                <button
                                  key={choice.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={checked}
                                  onClick={() => {
                                    setAnswersMap((prev) => ({ ...prev, [q.id]: choice.value }));
                                    if (errMsg) setStepErrors((prev) => ({ ...prev, [q.id]: "" }));
                                  }}
                                  className={`px-5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                    checked
                                      ? "bg-[#4B9C93] text-white border-[#4B9C93] shadow-xs"
                                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                                  }`}
                                >
                                  {choice.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.type === "multiple_choice" && (
                          <div
                            id={`question-input-${q.id}`}
                            role="radiogroup"
                            aria-label={q.prompt}
                            className="space-y-2"
                          >
                            {(q.options || []).map((optionText) => {
                              const checked = ans === optionText;
                              return (
                                <label
                                  key={optionText}
                                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all text-xs sm:text-sm ${
                                    checked
                                      ? "border-[#4B9C93] bg-[#E6F7F3]/50 font-semibold text-slate-900"
                                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`mc-${q.id}`}
                                    value={optionText}
                                    checked={checked}
                                    onChange={() => {
                                      setAnswersMap((prev) => ({ ...prev, [q.id]: optionText }));
                                      if (errMsg) setStepErrors((prev) => ({ ...prev, [q.id]: "" }));
                                    }}
                                    className="accent-[#4B9C93]"
                                  />
                                  <span>{optionText}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        {errMsg && (
                          <p role="alert" className="text-[11px] font-medium text-rose-600">
                            {errMsg}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

              <div>
                <label
                  htmlFor="apply-optional-note"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Additional Note to Hiring Team (Optional)
                </label>
                <textarea
                  id="apply-optional-note"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share any brief context relevant to this application..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] focus:bg-white"
                />
              </div>
            </div>
          ) : (
            /* ──── STEP 3: REVIEW & SUBMIT ──── */
            <div className="space-y-4">
              {submitError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2 font-semibold"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Role Summary */}
              <div className="p-4 rounded-2xl bg-[#F7F9F9] border border-slate-200">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Applying For
                </p>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5">
                  {internship?.role}
                </h3>
                <p className="text-xs font-semibold text-[#4B9C93]">{internship?.company}</p>
              </div>

              {/* Basic Details Review */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">Basic Details</h4>
                  <button
                    type="button"
                    onClick={() => setStep("basic")}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B9C93] hover:underline cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-slate-400 font-medium">Full Name</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">{basicDetails.name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-medium">Email</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5 break-all">
                      {basicDetails.email}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-medium">College / University</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">{basicDetails.college}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-medium">Resume Attached</dt>
                    <dd className="mt-0.5">
                      <a
                        href={basicDetails.resumeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-[#2b8a78] hover:underline max-w-full"
                      >
                        <span className="truncate">
                          {basicDetails.resumeName || getResumeDisplayName(basicDetails.resumeUrl)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold shrink-0">
                          <span>View</span>
                          <ExternalLink className="w-3 h-3" />
                        </span>
                      </a>
                    </dd>
                  </div>
                  {basicDetails.githubUrl?.trim() && (
                    <div>
                      <dt className="text-slate-400 font-medium">GitHub</dt>
                      <dd className="mt-0.5">
                        <a
                          href={basicDetails.githubUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#2b8a78] hover:underline break-all"
                        >
                          <span>{basicDetails.githubUrl.trim()}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </dd>
                    </div>
                  )}
                  {basicDetails.linkedinUrl?.trim() && (
                    <div>
                      <dt className="text-slate-400 font-medium">LinkedIn</dt>
                      <dd className="mt-0.5">
                        <a
                          href={basicDetails.linkedinUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#2b8a78] hover:underline break-all"
                        >
                          <span>{basicDetails.linkedinUrl.trim()}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </dd>
                    </div>
                  )}
                  {basicDetails.portfolioUrl?.trim() && (
                    <div className="sm:col-span-2">
                      <dt className="text-slate-400 font-medium">Portfolio</dt>
                      <dd className="mt-0.5">
                        <a
                          href={basicDetails.portfolioUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#2b8a78] hover:underline break-all"
                        >
                          <span>{basicDetails.portfolioUrl.trim()}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Company Questions Review — omitted when internship has no company questions */}
              {hasQuestions && (
                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Company Questions ({questions.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setStep("questions")}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B9C93] hover:underline cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {questions.map((q, idx) => {
                      const val = answersMap[q.id];
                      const displayVal =
                        q.type === "yes_no" && val
                          ? val.toLowerCase() === "yes"
                            ? "Yes"
                            : "No"
                          : val;
                      return (
                        <div key={q.id} className="text-xs space-y-0.5">
                          <div className="font-semibold text-slate-700">
                            {idx + 1}. {q.prompt}
                          </div>
                          <div className="text-slate-900 whitespace-pre-wrap pl-3 border-l-2 border-[#4B9C93]/30">
                            {displayVal ? (
                              displayVal
                            ) : (
                              <span className="italic text-slate-400">No response provided</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {notes.trim() && (
                    <div className="pt-2 border-t border-slate-100 text-xs">
                      <span className="font-semibold text-slate-700 block mb-0.5">
                        Additional Note:
                      </span>
                      <p className="text-slate-600 whitespace-pre-wrap">{notes.trim()}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Explicit Confirmation & Privacy Disclosure */}
              <div className="space-y-2">
                <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={explicitConfirm}
                    onChange={(e) => {
                      setExplicitConfirm(e.target.checked);
                      if (submitError) setSubmitError("");
                    }}
                    className="mt-0.5 accent-[#4B9C93] rounded"
                  />
                  <span>
                    I confirm that my application details
                    {hasQuestions ? ", answers," : ""} and selected resume are accurate and ready to submit.
                  </span>
                </label>
                <p className="text-[11px] leading-relaxed text-slate-600 px-1">
                  Your application will be handled by the recruiter under their privacy terms and by ShowMySkills under our{" "}
                  <Link
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1F5D56] font-semibold underline decoration-[#4B9C93]/70 underline-offset-2 hover:text-[#4B9C93] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93] rounded-xs"
                  >
                    Privacy Policy
                  </Link>{" "}
                  and{" "}
                  <Link
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1F5D56] font-semibold underline decoration-[#4B9C93]/70 underline-offset-2 hover:text-[#4B9C93] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93] rounded-xs"
                  >
                    Terms
                  </Link>
                  .
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        {!loadingProfile && !submittedRecord && !studentRoleError && !applicationGateError && (
          <div className="px-5 py-3.5 sm:px-6 border-t border-slate-100 bg-white flex items-center justify-between gap-3">
            <div>
              {step !== "basic" ? (
                <button
                  type="button"
                  onClick={() => {
                    setStepErrors({});
                    setSubmitError("");
                    setStep((prev) =>
                      prev === "review" && hasQuestions ? "questions" : "basic"
                    );
                  }}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <div>
              {step === "basic" && (
                <button
                  type="button"
                  onClick={handleContinueFromStep1}
                  disabled={uploadingResume}
                  className="px-5 py-2.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {hasQuestions ? "Continue to Questions" : "Continue to Review"}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {step === "questions" && (
                <button
                  type="button"
                  onClick={handleContinueFromStep2}
                  className="px-5 py-2.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <span>Continue to Review</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {step === "review" && (
                <button
                  type="button"
                  onClick={handleSubmitApplication}
                  disabled={submitting || !explicitConfirm}
                  className="px-5 py-2.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? "Submitting..." : "Confirm & Submit Application"}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
