import { isPdfResumeCandidate } from "../applications/applicationQuestionsHelper.mjs";

const hasText = (value) => typeof value === "string" && value.trim().length > 0;
const cleanText = (value) => (typeof value === "string" ? value.trim() : "");
const hasNamedItem = (items, field) =>
  Array.isArray(items) && items.some((item) => item && typeof item === "object" && hasText(item[field]));
const hasStudentSkill = (profile = {}) =>
  hasNamedItem(profile.skills, "name") ||
  (Array.isArray(profile.primarySkills) && profile.primarySkills.some(hasText));
const hasInterests = (profile = {}) =>
  Array.isArray(profile.interests) && profile.interests.some(hasText);
const hasVerifiedProfilePhoto = (profile = {}) =>
  hasText(profile.profileIcon) && profile.profilePhotoFaceVerified !== false;

/**
 * Compute SVG circular progress ring geometry and clamped percentage.
 */
export function getCircularProgressMetrics(percentage, radius = 36) {
  const parsed = typeof percentage === "string"
    ? Number(percentage.trim().replace(/%$/, ""))
    : Number(percentage);
  const safePercentage = Number.isFinite(parsed)
    ? Math.max(0, Math.min(100, Math.round(parsed)))
    : 0;
  const circumference = Number((2 * Math.PI * radius).toFixed(4));
  const strokeDashoffset = Number(
    (circumference - (safePercentage / 100) * circumference).toFixed(4)
  );
  return {
    percentage: safePercentage,
    radius,
    circumference,
    strokeDashoffset,
  };
}

/**
 * Return a validated http(s) URL string safe for clickable links, or "" if invalid/unsafe.
 */
export function toSafeHttpUrl(rawValue) {
  if (typeof rawValue !== "string") return "";
  const trimmed = rawValue.trim();
  if (!trimmed || /\s/.test(trimmed)) return "";
  if (/^[a-z][a-z\d+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return "";
  }
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.includes(".") && !trimmed.startsWith("/")
      ? `https://${trimmed}`
      : "";
  if (!candidate) return "";
  try {
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname.toLowerCase() !== "localhost")) {
      return "";
    }
    return parsed.href;
  } catch {
    return "";
  }
}

/**
 * Extract displayable Settings profile details, omitting empty/null/whitespace-only entries.
 */
export function getProfileDisplayDetails(profile = {}) {
  const headline = cleanText(profile.headline || profile.title);
  const openToWorkMessage = cleanText(profile.openToWorkMessage);

  const gradYear =
    Number.isInteger(Number(profile.graduationYear)) && Number(profile.graduationYear) > 0
      ? String(Number(profile.graduationYear))
      : "";

  const detailItems = [
    { key: "phone", label: "Phone", value: cleanText(profile.phone) },
    { key: "course", label: "Course", value: cleanText(profile.course) },
    { key: "branch", label: "Branch", value: cleanText(profile.branch) },
    { key: "graduationYear", label: "Graduation Year", value: gradYear },
    { key: "experienceLevel", label: "Experience Level", value: cleanText(profile.experienceLevel) },
  ].filter((item) => Boolean(item.value));

  const links = [
    { key: "github", label: "GitHub", raw: profile.githubUrl || profile.github },
    { key: "portfolio", label: "Portfolio", raw: profile.portfolioUrl },
    { key: "linkedin", label: "LinkedIn", raw: profile.linkedinUrl || profile.linkedin },
  ]
    .map((entry) => ({
      key: entry.key,
      label: entry.label,
      href: toSafeHttpUrl(entry.raw),
    }))
    .filter((entry) => Boolean(entry.href));

  const interests = Array.isArray(profile.interests)
    ? profile.interests.map(cleanText).filter(Boolean)
    : [];

  const certifications = Array.isArray(profile.certificationsList || profile.certifications)
    ? (profile.certificationsList || profile.certifications)
        .filter((item) => item && typeof item === "object" && (hasText(item.name) || hasText(item.issuingOrganization)))
        .map((item) => {
          const name = cleanText(item.name);
          const issuingOrganization = cleanText(item.issuingOrganization);
          let validationDate = "";
          if (item.validationDate) {
            const parsedDate = new Date(item.validationDate);
            if (!Number.isNaN(parsedDate.getTime())) {
              validationDate = parsedDate.toISOString().slice(0, 10);
            }
          }
          return { name, issuingOrganization, validationDate };
        })
        .filter((item) => Boolean(item.name || item.issuingOrganization))
    : [];

  const achievements = Array.isArray(profile.achievementsList || profile.achievements)
    ? (profile.achievementsList || profile.achievements)
        .filter((item) => item && typeof item === "object" && hasText(item.achievement))
        .map((item) => ({
          achievement: cleanText(item.achievement),
          year:
            Number.isInteger(Number(item.year)) && Number(item.year) > 0
              ? String(Number(item.year))
              : "",
        }))
    : [];

  const hasDetailsCardContent = Boolean(
    headline || openToWorkMessage || detailItems.length || links.length || interests.length
  );

  return {
    headline,
    openToWorkMessage,
    detailItems,
    links,
    interests,
    certifications,
    achievements,
    hasDetailsCardContent,
  };
}

/** Calculate student profile completion percentage using required profile criteria only. */
export function calculateStudentProfileCompletion(profile = {}) {
  const criteria = [
    [10, hasText(profile.name)],
    [5, hasText(profile.username)],
    [10, hasText(profile.headline)],
    [5, hasText(profile.email)],
    [5, hasText(profile.phone)],
    [5, hasText(profile.location)],
    [10, hasText(profile.college)],
    [5, hasText(profile.course)],
    [5, hasText(profile.branch)],
    [5, Number(profile.graduationYear) > 0],
    [5, hasText(profile.experienceLevel)],
    [15, hasVerifiedProfilePhoto(profile)],
    [15, isPdfResumeCandidate(profile.resumeUrl)],
  ];
  const total = criteria.reduce((score, [weight, complete]) => score + (complete ? weight : 0), 0);
  return Math.max(0, Math.min(100, Math.round(total)));
}

export function formatProfileData(user) {
  if (!user) return null;
  const hasStudentProfileFields = Boolean(
    "college" in user || "course" in user || "branch" in user || "skills" in user
  );
  const completionPercentage =
    hasStudentProfileFields && (!user.role || String(user.role).toLowerCase() === "student")
      ? calculateStudentProfileCompletion(user)
      : user.completionPercentage ?? 0;

  return {
    id: user._id || user.id || "",
    username: cleanText(user.username),
    name: user.name || "Student Candidate",
    email: user.email || "",
    role: user.roleTag || user.tag || "Student",
    isVerified: Boolean(user.emailVerified || user.studentVerificationStatus === "approved" || user.verified),
    isIdentityVerified: Boolean(user.isIdentityVerified || user.collegeIdVerified || user.studentVerificationStatus === "approved"),
    studentVerificationStatus: user.studentVerificationStatus || "not_submitted",
    graduationYearVerified: Boolean(user.graduationYearVerified),
    graduationYear: user.graduationYear ?? null,
    headline: cleanText(user.headline || user.title),
    college: cleanText(user.college),
    location: cleanText(user.location),
    phone: cleanText(user.phone),
    course: cleanText(user.course),
    branch: cleanText(user.branch),
    experienceLevel: cleanText(user.experienceLevel),
    githubUrl: cleanText(user.githubUrl || user.github),
    portfolioUrl: cleanText(user.portfolioUrl),
    linkedinUrl: cleanText(user.linkedinUrl || user.linkedin),
    openToWorkMessage: cleanText(user.openToWorkMessage),
    interests: Array.isArray(user.interests) ? user.interests.map(cleanText).filter(Boolean) : [],
    profileIcon: user.profileIcon || user.avatarUrl || null,
    resumeUrl: user.resumeUrl || "",
    primarySkills: Array.isArray(user.primarySkills) && user.primarySkills.length
      ? user.primarySkills
      : Array.isArray(user.skills)
      ? user.skills.map((skill) => (typeof skill === "string" ? skill : skill?.name)).filter(Boolean)
      : [],
    completionPercentage,
    starCount: Number(user.starCount ?? 0),
    reputationScore: user.reputationScore ?? 0,
    reputationMax: 100,
    topPercentile: user.topPercentile || "Student Engineer",
    metrics: user.metrics || [],
    aboutText: cleanText(user.bio || user.aboutText),
    skillsList: Array.isArray(user.skills) && user.skills.length
      ? user.skills.map((skill) => (typeof skill === "string" ? { name: skill, level: "advanced" } : skill)).filter((skill) => skill?.name)
      : [],
    projectsList: Array.isArray(user.projects) ? user.projects : [],
    certificationsList: Array.isArray(user.certifications) ? user.certifications : [],
    achievementsList: Array.isArray(user.achievements) ? user.achievements : [],
  };
}

/** Keep this list aligned with the student criteria in calculateProfileCompletion. */
export function getMissingStudentProfileFields(profile = {}) {
  const missing = [];
  const requireField = (isComplete, label) => {
    if (!isComplete) missing.push(label);
  };

  requireField(hasText(profile.name), "Full name");
  requireField(hasText(profile.username), "Username");
  requireField(hasText(profile.headline), "Professional headline");
  requireField(hasText(profile.email), "Email address");
  requireField(hasText(profile.phone), "Phone number");
  requireField(hasText(profile.location), "Location");
  requireField(hasText(profile.college), "College or university");
  requireField(hasText(profile.course), "Course");
  requireField(hasText(profile.branch), "Branch");
  requireField(Number(profile.graduationYear) > 0, "Graduation year");
  requireField(hasText(profile.experienceLevel), "Experience level");
  requireField(hasVerifiedProfilePhoto(profile), "Profile photo");
  requireField(isPdfResumeCandidate(profile.resumeUrl), "Resume");

  return missing;
}

export const STUDENT_PROFILE_FIELD_WEIGHTS = {
  "Full name": 10,
  Username: 5,
  "Professional headline": 10,
  "Email address": 5,
  "Phone number": 5,
  Location: 5,
  "College or university": 10,
  Course: 5,
  Branch: 5,
  "Graduation year": 5,
  "Experience level": 5,
  "Profile photo": 15,
  Resume: 15,
};

export function formatMissingFieldWithWeight(label) {
  const weight = STUDENT_PROFILE_FIELD_WEIGHTS[label];
  return weight ? `${label} (+${weight}%)` : label;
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
    "college" in user ||
      "course" in user ||
      "branch" in user ||
      "skills" in user ||
      "projects" in user ||
      "resumeUrl" in user
  );
  const completionPercentage = hasProfileDetails
    ? calculateStudentProfileCompletion(user)
    : hasExplicitPercentage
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

export function getPortfolioShareUrl({ username, id } = {}) {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://showmyskills.xyphx.com";
  const cleanUsername = String(username || "").trim().replace(/^@+/, "");
  if (cleanUsername) {
    return `${origin}/@${encodeURIComponent(cleanUsername)}`;
  }
  const cleanId = String(id || "").trim();
  if (cleanId) {
    return `${origin}/people/profile?id=${encodeURIComponent(cleanId)}`;
  }
  return `${origin}/profile`;
}

export async function sharePortfolio({ username, id, name } = {}) {
  const url = getPortfolioShareUrl({ username, id });
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: `${name || "Student"} — ShowMySkills Portfolio`,
        url,
      });
      return { shared: true, method: "native", url };
    } catch (err) {
      if (err?.name === "AbortError") {
        return { shared: false, method: "cancelled", url };
      }
    }
  }
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return { shared: true, method: "clipboard", url };
    } catch {
      // ignore clipboard failures
    }
  }
  return { shared: false, method: "none", url };
}
