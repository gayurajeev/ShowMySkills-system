/**
 * Shared frontend helpers for multi-step student internship applications
 * and company default/posting-specific application questions.
 */

export const QUESTION_TYPE_OPTIONS = [
  { value: "short_text", label: "Short Text" },
  { value: "long_text", label: "Long Text" },
  { value: "yes_no", label: "Yes / No" },
  { value: "multiple_choice", label: "Multiple Choice" },
];

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RESUME_MIME_TYPE = "application/pdf";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function extractFileExtension(value = "") {
  const clean = String(value || "").split("?")[0].split("#")[0].trim();
  if (!clean) return "";
  const base = clean.split("/").pop() || clean;
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  return base.slice(idx).toLowerCase();
}

export function isPdfResumeCandidate(url, explicitName = "") {
  const trimmedUrl = String(url || "").trim();
  if (!trimmedUrl || /\s/.test(trimmedUrl)) {
    return false;
  }

  const nameExt = extractFileExtension(explicitName);
  if (nameExt) {
    return nameExt === ".pdf";
  }

  const isRootRelative = trimmedUrl.startsWith("/") && !trimmedUrl.startsWith("//");
  const isUploadsRelative = trimmedUrl.startsWith("uploads/");
  let isHttpUrl = false;
  if (!isRootRelative && !isUploadsRelative) {
    try {
      const parsed = new URL(trimmedUrl);
      isHttpUrl =
        ["http:", "https:"].includes(parsed.protocol) &&
        Boolean(parsed.hostname) &&
        (parsed.hostname.includes(".") || parsed.hostname.toLowerCase() === "localhost");
    } catch {
      return false;
    }
  }

  if (!isRootRelative && !isUploadsRelative && !isHttpUrl) {
    return false;
  }

  const urlExt = extractFileExtension(trimmedUrl);
  if (urlExt) {
    return urlExt === ".pdf";
  }

  return true;
}

/**
 * Shared client-side validation for PDF-only resumes up to 5 MB.
 * Validates file extension, MIME type, non-empty size, and size limit.
 */
export function validateResumeFile(file) {
  if (!file || typeof file !== "object") {
    return { isValid: false, error: "Please choose a PDF file to upload." };
  }

  const fileName = String(file.name || file.originalname || "").trim();
  const ext = extractFileExtension(fileName);
  const mime = String(file.type || file.mimetype || "").trim().toLowerCase();

  if (ext !== ".pdf" || mime !== ALLOWED_RESUME_MIME_TYPE) {
    return {
      isValid: false,
      error: "Only PDF files (.pdf) are allowed. Please select a valid PDF document.",
    };
  }

  if (typeof file.size === "number") {
    if (file.size <= 0) {
      return {
        isValid: false,
        error: "Resume file cannot be empty.",
      };
    }
    if (file.size > MAX_RESUME_BYTES) {
      return {
        isValid: false,
        error: "Resume file size must be 5 MB or smaller.",
      };
    }
  }

  return { isValid: true, error: "" };
}

export function normalizeOptionalProfileUrl(rawValue, label = "URL") {
  if (rawValue === undefined || rawValue === null) {
    return { isValid: true, value: undefined };
  }
  const trimmed = String(rawValue).trim();
  if (!trimmed) {
    return { isValid: true, value: undefined };
  }

  try {
    const parsed = new URL(trimmed);
    const protocolOk = parsed.protocol === "http:" || parsed.protocol === "https:";
    const hostOk =
      Boolean(parsed.hostname) &&
      (parsed.hostname.includes(".") || parsed.hostname.toLowerCase() === "localhost");
    if (!protocolOk || !hostOk) {
      throw new Error("Invalid URL");
    }
    return { isValid: true, value: trimmed };
  } catch {
    return {
      isValid: false,
      value: undefined,
      error: `Please enter a valid ${label} starting with http:// or https://.`,
    };
  }
}

export function resolveCompanyLogoUrl(internship) {
  if (!internship || typeof internship !== "object") return null;

  const candidates = [
    internship.companyLogo,
    internship.companyData?.companyLogo,
    internship.companyData?.logo,
    typeof internship.postedBy === "object" && internship.postedBy
      ? internship.postedBy.companyProfile?.logo || internship.postedBy.profileIcon
      : null,
    internship.logo,
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "undefined") {
      continue;
    }
    if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return trimmed;
      }
    } catch {
      // Ignore invalid candidate URL and check next source
    }
  }

  return null;
}

export function getCompanyLogoAltText(companyName = "") {
  const clean = String(companyName || "").trim();
  return clean ? `${clean} logo` : "Company logo";
}

export function shouldShowCompanyLogo(logoUrl, hasLoadError = false) {
  return Boolean(logoUrl && !hasLoadError);
}

/**
 * Computes active steps for the Student Application Portal.
 * Omits "Company Questions" entirely when the posting has 0 questions.
 */
export function getApplicationSteps(questions = []) {
  const hasQuestions = Array.isArray(questions) && questions.length > 0;
  if (!hasQuestions) {
    return [
      { id: "basic", stepNumber: 1, title: "Basic Details" },
      { id: "review", stepNumber: 2, title: "Review & Submit" },
    ];
  }
  return [
    { id: "basic", stepNumber: 1, title: "Basic Details" },
    { id: "questions", stepNumber: 2, title: "Company Questions" },
    { id: "review", stepNumber: 3, title: "Review & Submit" },
  ];
}

export function generateClientQuestionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `q_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyQuestion(type = "short_text", order = 0) {
  return {
    id: generateClientQuestionId(),
    prompt: "",
    type,
    required: true,
    options: type === "multiple_choice" ? ["Option 1", "Option 2"] : [],
    order,
  };
}

export function cloneQuestionsForEditor(questions = []) {
  if (!Array.isArray(questions)) return [];
  return questions.map((q, idx) => ({
    id: q.id || generateClientQuestionId(),
    prompt: String(q.prompt || ""),
    type: QUESTION_TYPE_OPTIONS.some((t) => t.value === q.type) ? q.type : "short_text",
    required: Boolean(q.required),
    options:
      q.type === "multiple_choice" && Array.isArray(q.options)
        ? [...q.options]
        : [],
    order: idx,
  }));
}

export function reorderQuestionItem(list = [], fromIndex, toIndex) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((q, idx) => ({ ...q, order: idx }));
}

export function validateQuestionEditorList(questions = []) {
  const errors = {};
  if (!Array.isArray(questions)) {
    return { errors: { general: "Questions must be a list." }, isValid: false };
  }

  questions.forEach((q, idx) => {
    const key = q.id || `idx_${idx}`;
    const prompt = String(q.prompt || "").trim();
    if (!prompt) {
      errors[key] = "Question prompt is required.";
      return;
    }
    if (prompt.length > 300) {
      errors[key] = "Question prompt cannot exceed 300 characters.";
      return;
    }
    if (q.type === "multiple_choice") {
      const cleanedOpts = (Array.isArray(q.options) ? q.options : [])
        .map((o) => String(o || "").trim())
        .filter(Boolean);
      const uniqueCount = new Set(cleanedOpts.map((o) => o.toLowerCase())).size;
      if (cleanedOpts.length < 2 || uniqueCount < 2) {
        errors[key] = "Multiple-choice questions require at least 2 distinct options.";
      }
    }
  });

  return { errors, isValid: Object.keys(errors).length === 0 };
}

export function sanitizeQuestionsForSave(questions = []) {
  return (Array.isArray(questions) ? questions : []).map((q, idx) => ({
    id: q.id || generateClientQuestionId(),
    prompt: String(q.prompt || "").trim(),
    type: q.type || "short_text",
    required: Boolean(q.required),
    options:
      q.type === "multiple_choice"
        ? (Array.isArray(q.options) ? q.options : [])
            .map((o) => String(o || "").trim())
            .filter(Boolean)
        : [],
    order: idx,
  }));
}

export function getResumeDisplayName(url, explicitName = "") {
  if (explicitName && String(explicitName).trim()) {
    return String(explicitName).trim();
  }
  if (!url || !String(url).trim()) return "";
  try {
    const clean = String(url).split("?")[0];
    return decodeURIComponent(clean.split("/").pop() || "Resume");
  } catch {
    return "Resume";
  }
}

export function getAvailableStudentResumes(user) {
  if (!user) return [];
  const items = [];
  const seen = new Set();

  if (user.resumeUrl) {
    seen.add(user.resumeUrl);
    const name = getResumeDisplayName(user.resumeUrl);
    const selectable = isPdfResumeCandidate(user.resumeUrl, name);
    items.push({
      id: "profile-resume",
      url: user.resumeUrl,
      name,
      source: "Saved Profile Resume",
      isProfileDefault: true,
      isPdf: selectable,
      isSelectable: selectable,
      isLegacyNonPdf: !selectable,
    });
  }

  if (Array.isArray(user.applicationResumes)) {
    [...user.applicationResumes].reverse().forEach((entry, idx) => {
      if (!entry?.url || seen.has(entry.url)) return;
      seen.add(entry.url);
      const name = getResumeDisplayName(entry.url, entry.originalName);
      const selectable = isPdfResumeCandidate(entry.url, entry.originalName || name);
      items.push({
        id: `app-resume-${idx}`,
        url: entry.url,
        name,
        source: "Uploaded Application Resume",
        isProfileDefault: false,
        isPdf: selectable,
        isSelectable: selectable,
        isLegacyNonPdf: !selectable,
      });
    });
  }

  return items;
}

export function resolveInitialPortalResume(user) {
  const savedUrl = String(user?.resumeUrl || "").trim();
  if (!savedUrl) {
    return { activeResume: null, legacyProfileResume: null };
  }
  const savedName = getResumeDisplayName(savedUrl);
  if (isPdfResumeCandidate(savedUrl, savedName)) {
    return {
      activeResume: {
        url: savedUrl,
        name: savedName,
        source: "Saved Profile Resume",
      },
      legacyProfileResume: null,
    };
  }
  return {
    activeResume: null,
    legacyProfileResume: {
      url: savedUrl,
      name: savedName,
    },
  };
}

export function applyReplacementResumeToBasicDetails(prevBasicDetails = {}, uploadedData = {}) {
  const url = String(uploadedData.url || "").trim();
  if (!url) return prevBasicDetails;
  const name = getResumeDisplayName(url, uploadedData.originalName || uploadedData.name);
  return {
    ...prevBasicDetails,
    resumeUrl: url,
    resumeName: name,
    resumeSource: "Uploaded for This Application",
  };
}

export function prefillBasicDetailsFromUser(user) {
  const { activeResume } = resolveInitialPortalResume(user);

  return {
    name: user?.name || "",
    college: user?.college || user?.collegeProfile?.collegeName || "",
    email: user?.email || "",
    resumeUrl: activeResume?.url || "",
    resumeName: activeResume?.name || "",
    resumeSource: activeResume?.source || "",
    githubUrl: String(user?.githubUrl || user?.github || "").trim(),
    linkedinUrl: String(user?.linkedinUrl || user?.linkedin || "").trim(),
    portfolioUrl: String(user?.portfolioUrl || user?.portfolio || "").trim(),
  };
}

export function validateBasicDetailsStep(basicDetails = {}, { requireResume = true } = {}) {
  const errors = {};
  const name = String(basicDetails.name || "").trim();
  const college = String(basicDetails.college || "").trim();
  const email = String(basicDetails.email || "").trim();
  const resumeUrl = String(basicDetails.resumeUrl || "").trim();
  const resumeName = String(basicDetails.resumeName || "").trim();

  if (!name) {
    errors.name = "Full name is required.";
  }
  if (!college) {
    errors.college = "College or university name is required.";
  }
  if (!EMAIL_PATTERN.test(email)) {
    errors.email = "Please enter a valid email address.";
  }
  if (requireResume && !resumeUrl) {
    errors.resumeUrl = "Please select an existing PDF resume or upload one to continue.";
  } else if (resumeUrl && !isPdfResumeCandidate(resumeUrl, resumeName)) {
    errors.resumeUrl = "Only PDF resumes can be selected for new applications.";
  }

  const githubCheck = normalizeOptionalProfileUrl(basicDetails.githubUrl, "GitHub URL");
  if (!githubCheck.isValid) {
    errors.githubUrl = githubCheck.error;
  }

  const linkedinCheck = normalizeOptionalProfileUrl(basicDetails.linkedinUrl, "LinkedIn URL");
  if (!linkedinCheck.isValid) {
    errors.linkedinUrl = linkedinCheck.error;
  }

  const portfolioCheck = normalizeOptionalProfileUrl(basicDetails.portfolioUrl, "Portfolio URL");
  if (!portfolioCheck.isValid) {
    errors.portfolioUrl = portfolioCheck.error;
  }

  return { errors, isValid: Object.keys(errors).length === 0 };
}

export function validateCompanyQuestionsStep(questions = [], answersMap = {}) {
  const errors = {};
  const list = Array.isArray(questions) ? questions : [];

  for (const q of list) {
    const rawAns = answersMap[q.id];
    const ans = rawAns === undefined || rawAns === null ? "" : String(rawAns).trim();

    if (q.required && !ans) {
      errors[q.id] = "This question is required.";
      continue;
    }

    if (ans && q.type === "yes_no" && !["yes", "no"].includes(ans.toLowerCase())) {
      errors[q.id] = "Please select Yes or No.";
    }

    if (ans && q.type === "multiple_choice") {
      const opts = Array.isArray(q.options) ? q.options : [];
      if (!opts.includes(ans)) {
        errors[q.id] = "Please choose one of the listed options.";
      }
    }
  }

  return { errors, isValid: Object.keys(errors).length === 0 };
}

export function buildApplyPayload({
  internshipId,
  basicDetails,
  questions = [],
  answersMap = {},
  notes = "",
}) {
  const answers = (Array.isArray(questions) ? questions : [])
    .map((q) => {
      const val = answersMap[q.id];
      const trimmed = val === undefined || val === null ? "" : String(val).trim();
      return trimmed ? { questionId: q.id, answer: trimmed } : null;
    })
    .filter(Boolean);

  const basicPayload = {
    name: String(basicDetails?.name || "").trim(),
    college: String(basicDetails?.college || "").trim(),
    email: String(basicDetails?.email || "").trim(),
    resumeUrl: String(basicDetails?.resumeUrl || "").trim(),
    resumeName: String(
      basicDetails?.resumeName ||
        getResumeDisplayName(basicDetails?.resumeUrl)
    ).trim(),
  };

  const githubUrl = String(basicDetails?.githubUrl || "").trim();
  const linkedinUrl = String(basicDetails?.linkedinUrl || "").trim();
  const portfolioUrl = String(basicDetails?.portfolioUrl || "").trim();

  if (githubUrl) basicPayload.githubUrl = githubUrl;
  if (linkedinUrl) basicPayload.linkedinUrl = linkedinUrl;
  if (portfolioUrl) basicPayload.portfolioUrl = portfolioUrl;

  return {
    internshipId,
    basicDetails: basicPayload,
    answers,
    notes: String(notes || "").trim(),
  };
}
