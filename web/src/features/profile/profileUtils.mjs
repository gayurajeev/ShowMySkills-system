import { isPdfResumeCandidate } from "../applications/applicationQuestionsHelper.mjs";

const hasText = (value) => typeof value === "string" && value.trim().length > 0;
const hasNamedItem = (items, field) =>
  Array.isArray(items) && items.some((item) => item && typeof item === "object" && hasText(item[field]));

export function formatProfileData(user) {
  if (!user) return null;
  return {
    name: user.name || "Student Candidate",
    email: user.email || "",
    role: user.roleTag || user.tag || "Student",
    isVerified: Boolean(user.emailVerified || user.studentVerificationStatus === "approved" || user.verified),
    isIdentityVerified: user.studentVerificationStatus === "approved",
    studentVerificationStatus: user.studentVerificationStatus || "not_submitted",
    graduationYearVerified: Boolean(user.graduationYearVerified),
    graduationYear: user.graduationYear ?? null,
    headline: user.headline || user.title || "Student Developer",
    college: user.college || "",
    location: user.location || "",
    openToWorkMessage: user.openToWorkMessage || "Open to internships and full-time opportunities",
    profileIcon: user.profileIcon || user.avatarUrl || null,
    resumeUrl: user.resumeUrl || "",
    primarySkills: Array.isArray(user.primarySkills) && user.primarySkills.length
      ? user.primarySkills
      : Array.isArray(user.skills)
      ? user.skills.map((skill) => (typeof skill === "string" ? skill : skill?.name)).filter(Boolean)
      : [],
    completionPercentage: user.completionPercentage ?? 0,
    reputationScore: user.reputationScore ?? 0,
    reputationMax: 100,
    topPercentile: user.topPercentile || "Student Engineer",
    metrics: user.metrics || [],
    aboutText: user.bio || user.aboutText || "",
    skillsList: Array.isArray(user.skills) && user.skills.length
      ? user.skills.map((skill) => (typeof skill === "string" ? { name: skill, level: "advanced" } : skill)).filter((skill) => skill?.name)
      : [],
    projectsList: Array.isArray(user.projects) ? user.projects : [],
  };
}

/** Keep this list aligned with the student criteria in calculateProfileCompletion. */
export function getMissingStudentProfileFields(profile = {}) {
  const missing = [];
  const requireField = (isComplete, label) => {
    if (!isComplete) missing.push(label);
  };

  requireField(hasText(profile.name), "Full name");
  requireField(hasText(profile.headline), "Professional headline");
  requireField(hasText(profile.location), "Location");
  requireField(hasText(profile.profileIcon), "Profile photo");
  requireField(hasText(profile.college), "College or university");
  requireField(hasText(profile.course), "Course");
  requireField(hasText(profile.branch), "Branch");
  requireField(Number(profile.graduationYear) > 0, "Graduation year");
  requireField(
    hasNamedItem(profile.skills, "name") ||
      (Array.isArray(profile.primarySkills) && profile.primarySkills.some(hasText)),
    "At least one skill"
  );
  requireField(isPdfResumeCandidate(profile.resumeUrl), "Resume");

  return missing;
}

export function evaluateStudentApplicationRequirements(user) {
  if (!user) {
    return {
      canApply: false,
      verificationApproved: false,
      verificationStatus: "not_submitted",
      profileComplete: false,
      completionPercentage: 0,
      missingFields: [],
      message: "Please sign in with an approved student account to submit an application.",
    };
  }

  const verificationStatus =
    user.studentVerificationStatus || (user.collegeIdVerified ? "approved" : "not_submitted");
  const verificationApproved =
    verificationStatus === "approved" ||
    (!user.studentVerificationStatus && Boolean(user.collegeIdVerified));

  const missingFields = getMissingStudentProfileFields(user);
  const hasExplicitPercentage = typeof user.completionPercentage === "number";
  const hasProfileDetails = Boolean(
    "name" in user ||
      "skills" in user ||
      "projects" in user ||
      "resumeUrl" in user
  );
  const completionPercentage = hasExplicitPercentage
    ? Math.max(0, Math.min(100, Math.round(user.completionPercentage)))
    : missingFields.length === 0
    ? 100
    : 0;

  const profileComplete = hasProfileDetails
    ? completionPercentage >= 100 && missingFields.length === 0
    : completionPercentage >= 100;

  let message = "";
  if (!verificationApproved && !profileComplete) {
    message = `Before applying, your student identity verification must be approved and your profile completion must reach 100% (currently ${completionPercentage}%).`;
  } else if (!verificationApproved) {
    message =
      verificationStatus === "pending"
        ? "Your student identity verification is pending admin approval. Applications unlock once it is approved."
        : verificationStatus === "on_hold"
        ? "Your student identity verification is on hold. Update it in Verification Centre and wait for approval before applying."
        : verificationStatus === "rejected"
        ? "Your student identity verification needs changes before you can apply. Resubmit it in Verification Centre."
        : "Your student identity verification must be approved before you can submit an application.";
  } else if (!profileComplete) {
    const preview = missingFields.slice(0, 4).join(", ");
    const suffix = missingFields.length > 4 ? ", and more" : "";
    const missingText = preview ? ` Missing: ${preview}${suffix}.` : "";
    message = `Complete your student profile to 100% in Settings before applying (currently ${completionPercentage}%).${missingText}`;
  }

  return {
    canApply: verificationApproved && profileComplete,
    verificationApproved,
    verificationStatus,
    profileComplete,
    completionPercentage,
    missingFields,
    message,
  };
}

export function triggerCompletionAction(onComplete) {
  if (typeof onComplete === "function") onComplete();
}

export function getCompletionBannerState(percentage, missingFields = []) {
  const parsedPercentage = typeof percentage === "string"
    ? Number(percentage.trim().replace(/%$/, ""))
    : Number(percentage);
  const safePercentage = Number.isFinite(parsedPercentage)
    ? Math.max(0, Math.min(100, parsedPercentage))
    : 0;
  return {
    percentage: safePercentage,
    visible: safePercentage < 100,
  };
}

export const DEFAULT_PHONE_COUNTRY_CODE = "+91";
export const PHONE_COUNTRY_PLACEHOLDER = "Select country";

const RAW_PHONE_COUNTRY_CODES = [
  { code: "+61", country: "Australia" },
  { code: "+43", country: "Austria" },
  { code: "+973", country: "Bahrain" },
  { code: "+880", country: "Bangladesh" },
  { code: "+32", country: "Belgium" },
  { code: "+55", country: "Brazil" },
  { code: "+86", country: "China" },
  { code: "+45", country: "Denmark" },
  { code: "+20", country: "Egypt" },
  { code: "+358", country: "Finland" },
  { code: "+33", country: "France" },
  { code: "+49", country: "Germany" },
  { code: "+852", country: "Hong Kong" },
  { code: "+91", country: "India" },
  { code: "+62", country: "Indonesia" },
  { code: "+353", country: "Ireland" },
  { code: "+972", country: "Israel" },
  { code: "+39", country: "Italy" },
  { code: "+81", country: "Japan" },
  { code: "+254", country: "Kenya" },
  { code: "+965", country: "Kuwait" },
  { code: "+60", country: "Malaysia" },
  { code: "+52", country: "Mexico" },
  { code: "+977", country: "Nepal" },
  { code: "+31", country: "Netherlands" },
  { code: "+64", country: "New Zealand" },
  { code: "+234", country: "Nigeria" },
  { code: "+47", country: "Norway" },
  { code: "+968", country: "Oman" },
  { code: "+92", country: "Pakistan" },
  { code: "+63", country: "Philippines" },
  { code: "+48", country: "Poland" },
  { code: "+351", country: "Portugal" },
  { code: "+974", country: "Qatar" },
  { code: "+966", country: "Saudi Arabia" },
  { code: "+65", country: "Singapore" },
  { code: "+27", country: "South Africa" },
  { code: "+82", country: "South Korea" },
  { code: "+34", country: "Spain" },
  { code: "+94", country: "Sri Lanka" },
  { code: "+46", country: "Sweden" },
  { code: "+41", country: "Switzerland" },
  { code: "+66", country: "Thailand" },
  { code: "+90", country: "Turkey" },
  { code: "+971", country: "United Arab Emirates" },
  { code: "+44", country: "United Kingdom" },
  { code: "+1", country: "United States & Canada" },
  { code: "+84", country: "Vietnam" },
];

export const PHONE_COUNTRY_CODES = RAW_PHONE_COUNTRY_CODES
  .map((entry) => ({
    ...entry,
    label: `${entry.country} (${entry.code})`,
  }))
  .sort((a, b) => a.country.localeCompare(b.country, "en"));

const SORTED_COUNTRY_CODES = [...PHONE_COUNTRY_CODES]
  .map((item) => item.code)
  .sort((a, b) => b.length - a.length);

export function parseProfilePhone(rawPhone) {
  const trimmed = typeof rawPhone === "string" ? rawPhone.trim() : "";
  if (!trimmed) {
    return {
      countryCode: DEFAULT_PHONE_COUNTRY_CODE,
      phoneNumber: "",
    };
  }

  if (trimmed.startsWith("+")) {
    const matchedCode = SORTED_COUNTRY_CODES.find((code) => trimmed.startsWith(code));
    if (matchedCode) {
      return {
        countryCode: matchedCode,
        phoneNumber: trimmed.slice(matchedCode.length).trim(),
      };
    }

    const spacedMatch = trimmed.match(/^(\+\d{1,4})[\s-]+(.+)$/);
    if (spacedMatch) {
      return {
        countryCode: spacedMatch[1],
        phoneNumber: spacedMatch[2].trim(),
      };
    }
  }

  return {
    countryCode: DEFAULT_PHONE_COUNTRY_CODE,
    phoneNumber: trimmed,
  };
}

export function validateAndFormatProfilePhone(countryCode, rawPhoneNumber) {
  const phoneNumber = typeof rawPhoneNumber === "string" ? rawPhoneNumber.trim() : "";
  const code = typeof countryCode === "string" ? countryCode.trim() : "";

  if (!phoneNumber) {
    return { isValid: true, value: "", error: "" };
  }

  if (!code) {
    return {
      isValid: false,
      value: "",
      error: "Select a country calling code for your phone number.",
    };
  }

  if (!/^\+\d{1,4}$/.test(code)) {
    return {
      isValid: false,
      value: "",
      error: "Select a valid country calling code.",
    };
  }

  if (!/^[\d().\s-]+$/.test(phoneNumber)) {
    return {
      isValid: false,
      value: "",
      error: "Enter digits, spaces, or dashes without repeating the country code.",
    };
  }

  const formatted = `${code} ${phoneNumber}`.trim();
  const totalDigits = formatted.replace(/\D/g, "").length;
  const localDigits = phoneNumber.replace(/\D/g, "").length;
  if (localDigits < 4 || totalDigits < 7 || totalDigits > 15) {
    return {
      isValid: false,
      value: "",
      error: "Enter a valid phone number (7 to 15 digits including country code).",
    };
  }

  return {
    isValid: true,
    value: formatted,
    error: "",
  };
}
