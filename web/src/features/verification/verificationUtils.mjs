export const MAX_STUDENT_ID_BYTES = 5 * 1024 * 1024;
export const ALLOWED_STUDENT_ID_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];
export const ALLOWED_STUDENT_ID_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".pdf"];

export const LOGIN_VERIFICATION_REMINDER_DURATION_MS = 3000;
const LOGIN_REMINDER_STORAGE_KEY = "sms_verification_login_reminder_seen";
const LOGIN_PENDING_TRIGGER_KEY = "sms_verification_login_reminder_pending";

export const VERIFICATION_STATUS_META = {
  not_submitted: {
    label: "Not Submitted",
    tone: "slate",
    description: "Upload your college ID card to unlock full internship access.",
  },
  pending: {
    label: "Pending Review",
    tone: "amber",
    description: "Your student ID verification request is in the review queue.",
  },
  on_hold: {
    label: "On Hold",
    tone: "orange",
    description: "An administrator placed your verification on hold. Review notes and update if needed.",
  },
  approved: {
    label: "Approved",
    tone: "emerald",
    description: "Your student identity is verified.",
  },
  rejected: {
    label: "Rejected / Changes Requested",
    tone: "rose",
    description: "Please review admin feedback and resubmit your verification request.",
  },
};

export const MAX_STUDENT_ID_FILES = 2;
export const ALLOWED_STUDENT_ID_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];
export const ALLOWED_STUDENT_ID_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];

export function isPdfStudentIdFile(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  return type === "application/pdf" || name.endsWith(".pdf");
}

export function isImageStudentIdFile(file) {
  if (!file || isPdfStudentIdFile(file)) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  return (
    ALLOWED_STUDENT_ID_IMAGE_MIMES.includes(type) ||
    (!type && ALLOWED_STUDENT_ID_IMAGE_EXTS.some((ext) => name.endsWith(ext)))
  );
}

export function validateStudentIdFile(file) {
  if (!file) {
    return { valid: false, error: "Select a photo or PDF scan of your student ID card." };
  }
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  const hasAllowedExt = ALLOWED_STUDENT_ID_EXTS.some((ext) => name.endsWith(ext));

  if (!ALLOWED_STUDENT_ID_MIMES.includes(type) && !hasAllowedExt) {
    return {
      valid: false,
      error: "Only JPEG, PNG, WebP images or PDF scans are supported.",
    };
  }
  if (type && !ALLOWED_STUDENT_ID_MIMES.includes(type)) {
    return {
      valid: false,
      error: "Unsupported file type. Upload a JPEG, PNG, WebP image or PDF.",
    };
  }
  if (typeof file.size === "number" && file.size > MAX_STUDENT_ID_BYTES) {
    return {
      valid: false,
      error: "Student ID file must be 5 MB or smaller.",
    };
  }
  if (typeof file.size === "number" && file.size <= 0) {
    return {
      valid: false,
      error: "Selected file is empty.",
    };
  }
  return { valid: true, error: "" };
}

export function validateStudentIdSelection(files = []) {
  const list = Array.isArray(files) ? files.filter(Boolean) : [];
  if (list.length === 0) {
    return { valid: true, mode: "empty", error: "", items: [] };
  }

  if (list.length > MAX_STUDENT_ID_FILES) {
    return {
      valid: false,
      mode: "invalid",
      error: "You can submit at most 1 PDF file or 2 separate image files (front and back).",
      items: [],
    };
  }

  for (const file of list) {
    const check = validateStudentIdFile(file);
    if (!check.valid) {
      return { valid: false, mode: "invalid", error: check.error, items: [] };
    }
  }

  const pdfCount = list.filter((file) => isPdfStudentIdFile(file)).length;
  if (pdfCount > 1) {
    return {
      valid: false,
      mode: "invalid",
      error: "Upload only 1 PDF file containing both sides of your student ID.",
      items: [],
    };
  }

  if (pdfCount === 1 && list.length > 1) {
    return {
      valid: false,
      mode: "invalid",
      error: "Cannot submit a PDF and images together. Upload either 1 PDF or up to 2 images (JPG, PNG, or WebP).",
      items: [],
    };
  }

  if (pdfCount === 1) {
    return {
      valid: true,
      mode: "pdf",
      error: "",
      items: [{ file: list[0], side: "combined", label: "Front & Back (PDF)" }],
    };
  }

  return {
    valid: true,
    mode: "images",
    error: "",
    items: list.map((file, index) => ({
      file,
      side: index === 0 ? "front" : "back",
      label: index === 0 ? "Front of ID" : "Back of ID (Optional)",
    })),
  };
}

export function mergeStudentIdFileSelection(
  currentFiles = [],
  incomingFiles = [],
  { targetIndex = null, replaceAll = false, imagesOnly = false } = {}
) {
  const current = Array.isArray(currentFiles) ? currentFiles.filter(Boolean) : [];
  const incoming = Array.isArray(incomingFiles)
    ? incomingFiles.filter(Boolean)
    : incomingFiles
    ? [incomingFiles]
    : [];

  if (incoming.length === 0) {
    return {
      ...validateStudentIdSelection(current),
      files: current,
    };
  }

  if (imagesOnly) {
    for (const file of incoming) {
      if (isPdfStudentIdFile(file) || !isImageStudentIdFile(file)) {
        return {
          valid: false,
          mode: "invalid",
          error: "Only JPG, PNG, or WebP images can be captured or added as separate ID sides.",
          files: current,
          items: validateStudentIdSelection(current).items,
        };
      }
    }
  }

  let nextFiles;
  if (replaceAll) {
    nextFiles = [...incoming];
  } else if (targetIndex !== null && targetIndex !== undefined && targetIndex >= 0) {
    nextFiles = [...current];
    nextFiles[targetIndex] = incoming[0];
    nextFiles = nextFiles.filter(Boolean);
  } else {
    nextFiles = [...current, ...incoming];
  }

  const checked = validateStudentIdSelection(nextFiles);
  if (!checked.valid) {
    return {
      ...checked,
      files: current,
    };
  }

  return {
    ...checked,
    files: nextFiles,
  };
}

export function getVerificationStatusMeta(status) {
  const key = String(status || "not_submitted").toLowerCase();
  return VERIFICATION_STATUS_META[key] || VERIFICATION_STATUS_META.not_submitted;
}

export function canStudentSubmitVerification(status, latestRequest = null) {
  const normalized = String(status || "not_submitted").toLowerCase();
  if (normalized === "approved") return false;
  if (normalized === "pending") return Boolean(latestRequest?.changesRequested);
  return ["not_submitted", "on_hold", "rejected"].includes(normalized);
}

export function parseValidGraduationYear(value) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1900 || parsed > 2200) return null;
  return parsed;
}

export function markLoginVerificationReminderPending(storage) {
  if (!storage || typeof storage.setItem !== "function") return;
  try {
    storage.removeItem(LOGIN_REMINDER_STORAGE_KEY);
    storage.setItem(LOGIN_PENDING_TRIGGER_KEY, "1");
  } catch {
    // Ignore storage access failures in private/restricted browsers
  }
}

export function consumeLoginVerificationReminder(user, storage) {
  if (!user || String(user.role || "").toLowerCase() !== "student") return false;
  const isVerified = Boolean(user.collegeIdVerified || user.studentVerificationStatus === "approved");
  if (isVerified) return false;
  if (!storage || typeof storage.getItem !== "function") return false;

  try {
    const pending = storage.getItem(LOGIN_PENDING_TRIGGER_KEY) === "1";
    const seen = storage.getItem(LOGIN_REMINDER_STORAGE_KEY) === "1";
    if (!pending && seen) return false;
    storage.removeItem(LOGIN_PENDING_TRIGGER_KEY);
    storage.setItem(LOGIN_REMINDER_STORAGE_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function clearLoginVerificationReminderState(storage) {
  if (!storage || typeof storage.removeItem !== "function") return;
  try {
    storage.removeItem(LOGIN_PENDING_TRIGGER_KEY);
    storage.removeItem(LOGIN_REMINDER_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function sortVerificationRequestsFifo(requests = []) {
  return [...requests].sort((a, b) => {
    const tA = new Date(a?.createdAt || 0).getTime();
    const tB = new Date(b?.createdAt || 0).getTime();
    if (tA !== tB) return tA - tB;
    return String(a?.id || a?._id || "").localeCompare(String(b?.id || b?._id || ""));
  });
}

export function validateAdminActionDialog({ action, studentMessage = "", internalNote = "" } = {}) {
  const cleanMsg = typeof studentMessage === "string" ? studentMessage.trim() : "";
  const cleanInternal = typeof internalNote === "string" ? internalNote.trim() : "";

  if (!cleanInternal) {
    return {
      valid: false,
      error: "Internal Admin Note is required for Hold and Reject actions.",
      studentMessage: cleanMsg,
      internalNote: cleanInternal,
    };
  }

  if (action === "rejected" && !cleanMsg) {
    return {
      valid: false,
      error: "Message to Student is required when rejecting or requesting changes.",
      studentMessage: cleanMsg,
      internalNote: cleanInternal,
    };
  }

  return {
    valid: true,
    error: "",
    studentMessage: cleanMsg,
    internalNote: cleanInternal,
  };
}

export function isDraftDecisionValid(originalItem, draft) {
  if (!originalItem || !draft) return false;

  const targetStatus = draft.status ?? originalItem.status;
  const originalGradYear = parseValidGraduationYear(
    originalItem.graduationYear ?? originalItem.user?.graduationYear
  );
  const rawGradYear = draft.graduationYear !== undefined ? draft.graduationYear : originalGradYear;
  const hasGradYearText = rawGradYear !== undefined && rawGradYear !== null && String(rawGradYear).trim() !== "";
  const parsedGradYear = parseValidGraduationYear(rawGradYear);

  if (hasGradYearText && parsedGradYear === null) {
    return false;
  }

  const isStudent = String(originalItem.role || originalItem.user?.role || "").toLowerCase() === "student";
  if (targetStatus === "approved" && isStudent && parsedGradYear === null) {
    return false;
  }

  const cleanMessage = typeof draft.message === "string" ? draft.message.trim() : "";
  const cleanInternalNote =
    (typeof draft.internalNote === "string" ? draft.internalNote.trim() : "") ||
    (targetStatus === "on_hold" && typeof draft.holdReason === "string"
      ? draft.holdReason.trim()
      : targetStatus === "rejected" && typeof draft.rejectionReason === "string"
      ? draft.rejectionReason.trim()
      : "");

  const statusChanged = Boolean(draft.status && draft.status !== originalItem.status);
  if (statusChanged && targetStatus === "approved" && !cleanMessage) {
    return false;
  }
  if (statusChanged && targetStatus === "on_hold" && !cleanInternalNote) {
    return false;
  }
  if (statusChanged && targetStatus === "rejected" && (!cleanInternalNote || !cleanMessage)) {
    return false;
  }

  const gradYearChanged = parsedGradYear !== null && parsedGradYear !== originalGradYear;
  const messageAdded = cleanMessage.length > 0;
  const reasonAdded =
    cleanInternalNote.length > 0 ||
    (typeof draft.holdReason === "string" && draft.holdReason.trim().length > 0) ||
    (typeof draft.rejectionReason === "string" && draft.rejectionReason.trim().length > 0);

  return statusChanged || gradYearChanged || messageAdded || reasonAdded;
}

export function buildStagedBatchPayload(requests = [], draftsById = {}) {
  const decisions = [];
  for (const item of requests) {
    const id = String(item.id || item._id || "");
    const draft = draftsById[id];
    if (!id || !draft || !isDraftDecisionValid(item, draft)) continue;

    const parsedGradYear = parseValidGraduationYear(
      draft.graduationYear !== undefined
        ? draft.graduationYear
        : item.graduationYear ?? item.user?.graduationYear
    );
    const cleanInternalNote = typeof draft.internalNote === "string" ? draft.internalNote.trim() : "";
    const cleanMessage = typeof draft.message === "string" ? draft.message.trim() : "";

    decisions.push({
      id,
      status: draft.status || item.status,
      ...(parsedGradYear !== null ? { graduationYear: parsedGradYear } : {}),
      ...(cleanInternalNote ? { internalNote: cleanInternalNote } : {}),
      ...(draft.holdReason ? { holdReason: String(draft.holdReason).trim() } : {}),
      ...(draft.rejectionReason ? { rejectionReason: String(draft.rejectionReason).trim() } : {}),
      ...(cleanMessage ? { message: cleanMessage } : {}),
    });
  }
  return decisions;
}

export function getSubmittedVerificationDetails(request) {
  if (!request) return [];
  const entries = [];

  const institution = typeof request.institution === "string" ? request.institution.trim() : "";
  if (institution) {
    entries.push({
      key: "institution",
      label: "College / University",
      value: institution,
    });
  }

  const department = typeof request.department === "string" ? request.department.trim() : "";
  if (department) {
    entries.push({
      key: "department",
      label: "Department / Branch",
      value: department,
    });
  }

  const collegeIdCode =
    typeof request.collegeIdCode === "string" ? request.collegeIdCode.trim() : "";
  if (collegeIdCode) {
    entries.push({
      key: "collegeIdCode",
      label: "College ID Roll Number / Code",
      value: collegeIdCode,
    });
  }

  const rawGradYear =
    request.confirmedGraduationYear ??
    request.graduationYear ??
    request.studentSuppliedGraduationYear ??
    null;
  if (rawGradYear !== null && rawGradYear !== undefined && String(rawGradYear).trim() !== "") {
    entries.push({
      key: "graduationYear",
      label: "Graduation Year",
      value: String(rawGradYear).trim(),
      isGradYear: true,
    });
  }

  const notes = typeof request.notes === "string" ? request.notes.trim() : "";
  if (notes) {
    entries.push({
      key: "notes",
      label: "Additional Note",
      value: notes,
    });
  }

  return entries;
}

export function getLatestAdminVerificationMessage(request, fallbackMessage = null) {
  const direct = request?.latestAdminMessage;
  if (direct) {
    if (typeof direct === "string" && direct.trim()) {
      return { message: direct.trim(), timestamp: null };
    }
    if (typeof direct === "object" && typeof direct.message === "string" && direct.message.trim()) {
      return {
        message: direct.message.trim(),
        timestamp: direct.timestamp || null,
      };
    }
  }

  if (Array.isArray(request?.auditHistory)) {
    let best = null;
    let bestTs = -1;
    request.auditHistory.forEach((entry) => {
      if (entry?.action !== "message_sent") return;
      const text = typeof entry.note === "string" ? entry.note.trim() : "";
      if (!text) return;
      const ts = entry.timestamp ? new Date(entry.timestamp).getTime() : 0;
      const normalizedTs = Number.isFinite(ts) ? ts : 0;
      if (!best || normalizedTs >= bestTs) {
        bestTs = normalizedTs;
        best = {
          message: text,
          timestamp: entry.timestamp || null,
        };
      }
    });
    if (best) return best;
  }

  if (fallbackMessage) {
    if (typeof fallbackMessage === "string" && fallbackMessage.trim()) {
      return { message: fallbackMessage.trim(), timestamp: null };
    }
    if (
      typeof fallbackMessage === "object" &&
      typeof fallbackMessage.message === "string" &&
      fallbackMessage.message.trim()
    ) {
      return {
        message: fallbackMessage.message.trim(),
        timestamp: fallbackMessage.timestamp || null,
      };
    }
  }

  return null;
}
