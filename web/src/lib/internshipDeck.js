/**
 * Internship Deck Logic & Utilities
 * Handles deck reload, shuffle, deduplication, status annotation (saved/applied), pagination, and empty state categorization.
 */

// Application End Date helpers (matches backend end-of-day UTC calendar semantics)
export function parseDeadlineDate(rawValue) {
  if (!rawValue) return null;
  if (rawValue instanceof Date) {
    return Number.isNaN(rawValue.getTime()) ? null : rawValue;
  }
  const str = String(rawValue).trim();
  if (!str) return null;

  const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const utcDate = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
    if (
      Number.isNaN(utcDate.getTime()) ||
      utcDate.getUTCFullYear() !== year ||
      utcDate.getUTCMonth() !== month - 1 ||
      utcDate.getUTCDate() !== day
    ) {
      return null;
    }
    return utcDate;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isInternshipDeadlinePassed(internship, referenceDate = new Date()) {
  if (!internship?.applicationDeadline) return false;
  const deadline = parseDeadlineDate(internship.applicationDeadline);
  if (!deadline) return false;
  const now = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  return deadline.getTime() < now.getTime();
}

export function resolveEffectiveInternshipStatus(internship, referenceDate = new Date()) {
  if (!internship) return "active";
  const currentStatus = internship.status || "active";
  if (currentStatus !== "active") {
    return currentStatus;
  }
  if (isInternshipDeadlinePassed(internship, referenceDate)) {
    return "closed";
  }
  return currentStatus;
}

export function formatDeadlineDateInputValue(rawValue) {
  const parsed = parseDeadlineDate(rawValue);
  if (!parsed) return "";
  return parsed.toISOString().slice(0, 10);
}

export function formatApplicationEndDate(rawValue) {
  const parsed = parseDeadlineDate(rawValue);
  if (!parsed) return "";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Pay period suffix helper
export function getPayPeriodSuffix(period) {
  const normalized = String(period || "monthly").trim().toLowerCase();
  switch (normalized) {
    case "daily":
    case "day":
      return " / day";
    case "hourly":
    case "hour":
      return " / hour";
    case "total":
    case "total for the internship":
      return " total";
    case "monthly":
    case "month":
    default:
      return " / month";
  }
}

// Format work mode display as Remote, Hybrid, or On-site
export function formatWorkMode(mode) {
  const normalized = String(mode || "onsite").trim().toLowerCase();
  if (normalized === "remote") return "Remote";
  if (normalized === "hybrid") return "Hybrid";
  return "On-site";
}

// Format location: returns trimmed location for Hybrid/On-site, or null if remote / empty / placeholder
export function formatLocation(location, mode) {
  const normalizedMode = String(mode || "onsite").trim().toLowerCase();
  if (normalizedMode === "remote") {
    return null;
  }
  if (typeof location !== "string") return null;
  const trimmed = location.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower === "remote" ||
    lower === "location not specified" ||
    lower === "not specified" ||
    lower === "n/a" ||
    lower === "none" ||
    lower === "-"
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Safely normalizes optional text fields to a clean trimmed string.
 * Handles null, undefined, numbers, objects, booleans, and whitespace-only strings
 * without throwing or using broad coercion (avoids "[object Object]").
 * Returns an empty string for missing or invalid values.
 *
 * @param {any} value - Optional text value
 * @returns {string} Trimmed string if valid, or ""
 */
export function normalizeOptionalText(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  if (value instanceof String) {
    return value.toString().trim();
  }
  return "";
}

/**
 * Evaluates whether skills auto-scrolling should be triggered based on overflow
 * and reduced-motion user preferences.
 *
 * @param {number} scrollWidth - Total scrollable width
 * @param {number} clientWidth - Visible container width
 * @param {boolean} prefersReducedMotion - User preference for reduced motion
 * @returns {boolean} True if auto-scrolling should initiate
 */
export function shouldAutoScrollSkills(scrollWidth, clientWidth, prefersReducedMotion = false) {
  if (prefersReducedMotion) return false;
  if (typeof scrollWidth !== "number" || typeof clientWidth !== "number") return false;
  const maxScroll = scrollWidth - clientWidth;
  return maxScroll > 1;
}

// Shared formatting rule for compensation across cards, details, and deck
export function formatStipend(item) {
  if (!item) return "Unpaid";

  const compType = String(item.compensationType || "").trim().toLowerCase();
  if (compType === "unpaid") return "Unpaid";
  if (compType === "skill-based") return "Skill-based";

  const rawStipend = typeof item.stipend === "string" ? item.stipend.trim() : "";
  const rawStipendText = typeof item.stipendText === "string" ? item.stipendText.trim() : "";
  const existingText = rawStipendText || rawStipend;

  if (existingText.toLowerCase() === "unpaid") return "Unpaid";
  if (existingText.toLowerCase() === "skill-based") return "Skill-based";

  const suffix = getPayPeriodSuffix(item.payPeriod);

  // Check numeric min and max
  const parseAmount = (val) => {
    if (val == null || val === "" || val === "undefined" || val === "null") return NaN;
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? num : NaN;
  };

  const min = parseAmount(item.stipendMin);
  const max = parseAmount(item.stipendMax);
  const isFixedMode = item.stipendMode === "fixed";

  if (!isNaN(min) && !isNaN(max)) {
    if (min === max || isFixedMode) {
      return `₹${min.toLocaleString("en-IN")}${suffix}`;
    }
    const lower = Math.min(min, max);
    const upper = Math.max(min, max);
    return `₹${lower.toLocaleString("en-IN")}–₹${upper.toLocaleString("en-IN")}${suffix}`;
  }

  if (!isNaN(min)) {
    return `₹${min.toLocaleString("en-IN")}${suffix}`;
  }

  if (!isNaN(max)) {
    return `₹${max.toLocaleString("en-IN")}${suffix}`;
  }

  // Parse existing text if min/max not directly provided as numbers
  if (existingText) {
    const lowerText = existingText.toLowerCase();
    if (
      lowerText === "₹0" ||
      lowerText === "0" ||
      lowerText === "₹0 / month" ||
      lowerText === "undefined" ||
      lowerText === "null" ||
      lowerText.includes("nan")
    ) {
      return compType === "paid" ? "Paid" : "Unpaid";
    }

    // Check for range pattern e.g. "₹10,000 - ₹10,000 / month" or "10000 - 15000"
    const rangeMatch = existingText.match(/₹?\s*([\d,]+(?:\.\d+)?)\s*[-–]\s*₹?\s*([\d,]+(?:\.\d+)?)(.*)/);
    if (rangeMatch) {
      const num1Str = rangeMatch[1].replace(/,/g, "");
      const num2Str = rangeMatch[2].replace(/,/g, "");
      const num1 = Number(num1Str);
      const num2 = Number(num2Str);
      let periodPart = rangeMatch[3].trim();
      if (!periodPart) periodPart = suffix;
      else if (!periodPart.startsWith(" ")) periodPart = " " + periodPart;

      if (num1 === num2) {
        return `₹${num1.toLocaleString("en-IN")}${item.payPeriod ? suffix : periodPart}`;
      } else if (Number.isFinite(num1) && Number.isFinite(num2)) {
        const lower = Math.min(num1, num2);
        const upper = Math.max(num1, num2);
        return `₹${lower.toLocaleString("en-IN")}–₹${upper.toLocaleString("en-IN")}${item.payPeriod ? suffix : periodPart}`;
      }
    }

    // Check for single amount pattern e.g. "₹10,000" or "₹10,000 / month"
    const singleMatch = existingText.match(/₹?\s*([\d,]+(?:\.\d+)?)(.*)/);
    if (singleMatch) {
      const num = Number(singleMatch[1].replace(/,/g, ""));
      if (Number.isFinite(num) && num > 0) {
        let periodPart = singleMatch[2].trim();
        if (!periodPart || item.payPeriod) periodPart = suffix;
        else if (!periodPart.startsWith(" ")) periodPart = " " + periodPart;
        return `₹${num.toLocaleString("en-IN")}${periodPart}`;
      }
    }

    if (compType === "flexible" || lowerText === "flexible") return "Flexible";

    // Clean duplicate currency symbols if any
    return existingText.replace(/₹\s*₹/g, "₹");
  }

  if (compType === "flexible") return "Flexible";
  if (compType === "paid") return "Paid";
  return "Unpaid";
}

export function slugifyCompanyHandle(value = "") {
  return String(value || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 40);
}

export function getCompanyProfileUrl(companyName = "", companyUsername = "") {
  const handle = slugifyCompanyHandle(companyUsername || companyName);
  return handle ? `/company/@${encodeURIComponent(handle)}` : "/internships";
}

export function normalizeExternalUrl(raw = "") {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  return `https://${trimmed}`;
}

const KNOWN_COMPANY_LOGOS = {
  xyphx: "/XyphXlogo.png",
};

export function resolveKnownCompanyLogo(src = "", companyName = "", companyUsername = "") {
  const trimmed = typeof src === "string" ? src.trim() : "";
  if (
    trimmed &&
    trimmed.toLowerCase() !== "null" &&
    trimmed.toLowerCase() !== "undefined" &&
    (/^https?:\/\//i.test(trimmed) || (trimmed.startsWith("/") && !trimmed.startsWith("//")))
  ) {
    return trimmed;
  }
  const slug = slugifyCompanyHandle(companyUsername || companyName);
  return KNOWN_COMPANY_LOGOS[slug] || "";
}

// Convert backend internship fields into the card format.
export function mapInternship(
  item,
  { savedIds = new Set(), appliedIds = new Set(), acceptedIds = new Set() } = {}
) {
  if (!item) return null;
  const id = String(item._id || item.id || "");
  const stipend = formatStipend(item);
  const mode = String(item.mode || "onsite").trim().toLowerCase();
  const workMode = formatWorkMode(mode);
  const location = formatLocation(item.location, mode);
  const companyName = item.company || "Unknown Company";
  const companyUsername = item.companyUsername || slugifyCompanyHandle(companyName);
  const companyProfileUrl =
    item.companyProfileUrl || getCompanyProfileUrl(companyName, companyUsername);
  const companyLogo = resolveKnownCompanyLogo(item.companyLogo, companyName, companyUsername);

  return {
    id,
    companyName,
    companyUsername,
    companyHandle: companyUsername ? `@${companyUsername}` : "",
    companyProfileUrl,
    companyLogo,
    posterImage: item.posterImage || "",
    companyLogoText: item.company?.toUpperCase() || "COMPANY",
    companyLogoSubText: "",
    roleTitle: item.role || "Internship",
    location: location || "",
    mode,
    workMode,
    payPeriod: item.payPeriod || (item.compensationType === "paid" ? "monthly" : null),
    compensationType: item.compensationType || "paid",
    stipend,
    stipendMin: item.stipendMin,
    stipendMax: item.stipendMax,
    duration: item.duration || "Not specified",
    skills: Array.isArray(item.skills) ? item.skills : [],
    // Genuine company verification badge only: never derive or enable isVerified from accepted/interested action history
    isVerified: Boolean(item.isVerified),
    isSaved: savedIds instanceof Set ? savedIds.has(id) : Boolean(item.isSaved),
    isApplied: appliedIds instanceof Set ? appliedIds.has(id) : Boolean(item.isApplied),
    isAccepted: acceptedIds instanceof Set ? acceptedIds.has(id) : Boolean(item.isAccepted),
    jobType: item.employmentType || "Internship",
    postedTime: item.createdAt
      ? new Date(item.createdAt).toLocaleDateString("en-IN")
      : "Recently posted",
    description:
      normalizeOptionalText(item.responsibilities) ||
      normalizeOptionalText(item.description),
    applicationUrl: normalizeOptionalText(item.applicationUrl),
    department: normalizeOptionalText(item.department),
    track: normalizeOptionalText(item.track),
    applicationDeadline: item.applicationDeadline || null,
    isDeadlineExpired: Boolean(item.isDeadlineExpired || isInternshipDeadlinePassed(item)),
    status: resolveEffectiveInternshipStatus(item),
  };
}

/**
 * Shuffles an array of internships using Fisher-Yates algorithm.
 * Returns a new shuffled array without mutating the original.
 */
export function shuffleInternships(items) {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Deduplicates an array of internship objects by their ID,
 * ensuring no duplicates within the array and excluding any ID in existingIds.
 */
export function deduplicateInternships(items, existingIds = new Set()) {
  if (!Array.isArray(items)) return [];
  const seen = existingIds instanceof Set ? new Set(existingIds) : new Set(existingIds || []);
  const unique = [];

  for (const item of items) {
    if (!item) continue;
    const id = String(item.id || item._id || "");
    if (id && !seen.has(id)) {
      seen.add(id);
      unique.push(item);
    }
  }

  return unique;
}

/**
 * Extracts student action and application status sets:
 * - savedIds: internships marked saved (saved === true)
 * - appliedIds: internships applied to via applications
 * - acceptedIds: internships marked accepted/interested
 *
 * NOTE: These sets are used for status badging (showing "Saved" badge on cards)
 * and duplicate application prevention. Active internships are NOT excluded based on this history.
 */
export function extractStudentStatusSets(actions = [], applications = []) {
  const savedIds = new Set();
  const acceptedIds = new Set();
  const appliedIds = new Set();

  if (Array.isArray(actions)) {
    for (const item of actions) {
      if (!item) continue;
      const intern = item.internship;
      const id = typeof intern === "string" ? intern : intern?._id || intern?.id;
      if (!id) continue;

      if (item.saved === true) savedIds.add(String(id));
      if (item.decision === "accepted") acceptedIds.add(String(id));
    }
  }

  if (Array.isArray(applications)) {
    for (const app of applications) {
      if (!app) continue;
      const intern = app.internship;
      const id = typeof intern === "string" ? intern : intern?._id || intern?.id;
      if (id) appliedIds.add(String(id));
    }
  }

  return { savedIds, acceptedIds, appliedIds };
}

/**
 * Filters incoming internships for the current deck cycle.
 * Only deduplicates against already seen/present items in the current deck cycle.
 * Does NOT exclude items based on past actions (accepted, saved, rejected/skipped).
 */
export function filterCycleInternships(items, seenInCycle = new Set()) {
  if (!Array.isArray(items)) return [];
  const seenSet = seenInCycle instanceof Set ? seenInCycle : new Set(seenInCycle || []);

  const seenInBatch = new Set();
  const eligible = [];

  for (const item of items) {
    if (!item) continue;
    const id = String(item.id || item._id || "");
    if (!id) continue;
    // Do not repeat cards already shown in the current browsing cycle
    if (seenSet.has(id)) continue;
    // Deduplicate within the incoming batch
    if (seenInBatch.has(id)) continue;

    seenInBatch.add(id);
    eligible.push(item);
  }

  return eligible;
}

/**
 * Builds query parameters for fetching internships.
 */
export function buildInternshipQueryParams({
  page = 1,
  limit = 10,
  filters = {},
  search = "",
} = {}) {
  const params = new URLSearchParams();

  if (page) params.set("page", String(page));
  if (limit) params.set("limit", String(limit));

  if (filters.mode) params.set("mode", filters.mode);
  if (filters.location?.trim()) params.set("location", filters.location.trim());
  if (filters.skill?.trim()) params.set("skill", filters.skill.trim());
  if (filters.verified) params.set("verified", filters.verified);
  if (filters.department?.trim()) params.set("department", filters.department.trim());
  if (filters.track?.trim()) params.set("track", filters.track.trim());

  const searchTerm = (search || filters.search || "").trim();
  if (searchTerm) params.set("search", searchTerm);

  return params.toString();
}

/**
 * Categorizes why the deck is empty to display the most helpful state.
 */
export function determineEmptyReason({
  totalAvailable = 0,
  deckCount = 0,
  hasFilters = false,
  apiError = null,
} = {}) {
  if (apiError) return "error";
  if (deckCount > 0) return null;
  if (hasFilters) return "no_filter_matches";
  if (totalAvailable === 0) return "no_internships";
  return "exhausted";
}

/**
 * Fetch action and application records from the server to compute status sets.
 */
export async function fetchUserStatusSets(apiUrl, token, customFetch = fetch) {
  if (!token) {
    return { savedIds: new Set(), acceptedIds: new Set(), appliedIds: new Set() };
  }

  try {
    const headers = { Authorization: `Bearer ${token}` };

    const [actionsRes, appsRes] = await Promise.all([
      customFetch(`${apiUrl}/internship-actions/my-actions`, { headers }).catch(() => null),
      customFetch(`${apiUrl}/applications/my-applications`, { headers }).catch(() => null),
    ]);

    let actions = [];
    let applications = [];

    if (actionsRes && actionsRes.ok) {
      const data = await actionsRes.json();
      if (data.success && Array.isArray(data.data)) {
        actions = data.data;
      }
    }

    if (appsRes && appsRes.ok) {
      const data = await appsRes.json();
      if (data.success && Array.isArray(data.data)) {
        applications = data.data;
      }
    }

    return extractStudentStatusSets(actions, applications);
  } catch (error) {
    console.warn("Unable to fetch user status sets:", error);
    return { savedIds: new Set(), acceptedIds: new Set(), appliedIds: new Set() };
  }
}

/**
 * Un-saves an internship and marks it rejected, keeping both states in sync in the backend.
 * Does not alter or delete unrelated action or application history.
 */
export async function removeSavedAndRejectInternship(internshipId, saveActionFn) {
  if (!internshipId || typeof saveActionFn !== "function") return;
  // 1. Remove saved state
  await saveActionFn(internshipId, "unsaved");
  // 2. Mark rejected
  await saveActionFn(internshipId, "rejected");
}

// Predefined set of internship IDs supporting static export and testing
export const STATIC_INTERNSHIP_IDS = [
  "preview",
  "67bb8e7d206f4a38b9c1d010",
  "6aedba12af1b785ac48da1da",
  "xyphxInternship",
  "int1",
  "int2",
  "int3",
  "int4",
  "int5",
  "int6",
  "int7",
  "int8",
  "int9",
  "int10",
  "card_acc",
  "card_sav",
  "card_rej",
  "card_app",
  "card_new",
  "card_1",
  "card_2",
  "card_accepted_unverified",
  "card_accepted_verified",
  "card_plain_verified",
  "card_not_sav",
  "intern-1",
  "intern-2",
];

export async function getInternshipStaticParams() {
  const ids = new Set(STATIC_INTERNSHIP_IDS);

  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
    const res = await fetch(`${apiUrl}/internships?limit=100`, { next: { revalidate: 0 } });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.data)) {
        for (const item of data.data) {
          const id = item._id || item.id;
          if (id) ids.add(String(id));
        }
      }
    }
  } catch {
    // API not reachable during static build
  }

  return Array.from(ids).map((id) => ({ id }));
}
