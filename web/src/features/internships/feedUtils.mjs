import { VERIFICATION_REMINDER_DESCRIPTION } from "../verification/reminderModalUtils.mjs";
import {
  calculateStudentProfileCompletion,
  getMissingStudentProfileFields,
} from "../profile/profileUtils.mjs";

export function getDiscoveryViewState({
  loading,
  searchPending,
  error,
  hasCards,
  hasActiveFilters,
  loadingMore,
  hasNextPage,
}) {
  if (loading || searchPending) return "loading";
  if (error) return "error";
  if (hasCards) return "cards";
  if (loadingMore || hasNextPage) return "checkingMore";
  if (hasActiveFilters) return "noMatches";
  return "empty";
}

export function retryDiscoveryPage(fetchInternships, filters) {
  return fetchInternships(filters, 1, false);
}

export function clearDiscoveryFilters({
  setFilters,
  setSearchQuery,
  setSearchPending,
  setShowFilters,
  setAppliedFilters,
  fetchInternships,
  emptyFilters,
}) {
  const clearedFilters = { ...emptyFilters, search: "" };
  setFilters({ ...emptyFilters });
  setSearchQuery("");
  setSearchPending(false);
  setShowFilters(false);
  setAppliedFilters(clearedFilters);
  return fetchInternships(clearedFilters, 1, false);
}

export function buildInternshipPageQuery(filters, page, limit) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));

  for (const key of ["mode", "location", "skill", "verified", "search"]) {
    const value = filters[key];
    if (typeof value === "string" && value.trim()) {
      params.set(key, value.trim());
    }
  }

  return params;
}

export function isValidInternshipPage(data) {
  return Boolean(
    data?.success &&
      Array.isArray(data.data) &&
      data.data.every(
        (item) => item && typeof item === "object" && item._id
      ) &&
      typeof data.pagination?.hasNextPage === "boolean"
  );
}

export function getDiscoveryErrorMessage(error) {
  return error?.message === "INVALID_RESPONSE"
    ? "Internship results could not be displayed. Please try again."
    : "We couldn’t load internships right now. Check your connection and try again.";
}

export function mergeUniqueInternships(existing, incoming) {
  const seenIds = new Set(existing.map((item) => item.id));
  return [
    ...existing,
    ...incoming.filter((item) => {
      if (!item?.id || seenIds.has(item.id)) return false;
      seenIds.add(item.id);
      return true;
    }),
  ];
}

export function getNextInternshipPage(currentPage, hasNextPage) {
  return hasNextPage ? currentPage + 1 : null;
}

export function shouldPrefetchInternships({
  activeTab,
  loading,
  loadingMore,
  hasNextPage,
  error,
  loadMoreError,
  searchPending,
  cardsRemaining,
}) {
  return Boolean(
    activeTab === "Internships" &&
      !loading &&
      !loadingMore &&
      hasNextPage &&
      !error &&
      !loadMoreError &&
      !searchPending &&
      cardsRemaining <= 3
  );
}

export function createPageRequestRegistry() {
  const requests = new Set();
  const keyFor = (version, page) => `${version}:${page}`;

  return {
    begin(version, page) {
      const key = keyFor(version, page);
      if (requests.has(key)) return false;
      requests.add(key);
      return true;
    },
    finish(version, page) {
      requests.delete(keyFor(version, page));
    },
    clear() {
      requests.clear();
    },
  };
}

export function getSwipeDirection(offsetX, velocityX) {
  if (offsetX > 110 || velocityX > 400) return "right";
  if (offsetX < -110 || velocityX < -400) return "left";
  return null;
}

export const GUEST_LOGIN_PATH = "/login";

export function requiresGuestLogin(accessToken) {
  return !String(accessToken || "").trim();
}

export function getGuestLoginBannerContent(action) {
  const normalized = String(action || "").trim().toLowerCase();
  if (normalized === "accept" || normalized === "accepted" || normalized === "right") {
    return {
      action: "accepted",
      title: "Log in required to accept internships",
      message: "Sign in to your account to express interest and start applying to roles.",
      ctaLabel: "Log in",
      loginPath: GUEST_LOGIN_PATH,
    };
  }
  if (normalized === "skip" || normalized === "rejected" || normalized === "left") {
    return {
      action: "rejected",
      title: "Log in required to skip internships",
      message: "Sign in so your skipped roles are remembered across your discovery feed.",
      ctaLabel: "Log in",
      loginPath: GUEST_LOGIN_PATH,
    };
  }
  if (
    normalized === "save" ||
    normalized === "saved" ||
    normalized === "unsave" ||
    normalized === "unsaved"
  ) {
    return {
      action: "saved",
      title: "Log in required to save internships",
      message: "Sign in to bookmark internships and access your saved list anytime.",
      ctaLabel: "Log in",
      loginPath: GUEST_LOGIN_PATH,
    };
  }
  return {
    action: normalized || "action",
    title: "Log in required to continue",
    message: "Sign in to accept, skip, or save internships on ShowMySkills.",
    ctaLabel: "Log in",
    loginPath: GUEST_LOGIN_PATH,
  };
}

export function resolveGuestActionAttempt({ accessToken, action, onRequireLogin } = {}) {
  if (!requiresGuestLogin(accessToken)) {
    return { blocked: false, prompt: null };
  }
  const prompt = getGuestLoginBannerContent(action);
  if (typeof onRequireLogin === "function") {
    onRequireLogin(prompt);
  }
  return { blocked: true, prompt };
}

export function deriveStudentEligibilityFromUser(user, referenceDate = new Date()) {
  if (!user) return null;
  const role = String(user.role || user.user?.role || "").trim().toLowerCase();
  if (!role) return null;

  if (role !== "student") {
    return {
      role,
      verificationStatus: "approved",
      isVerified: true,
      graduationExpired: false,
      canOpenDetails: true,
      canSaveInternships: true,
      canViewSavedInternships: true,
      canUseChats: true,
      canSwipeDiscover: true,
      blockCode: null,
      discoveryBlockCode: null,
      blockMessage: "",
    };
  }

  const rawStatus = String(user.studentVerificationStatus || "").trim().toLowerCase();
  const isApproved = user.collegeIdVerified === true || rawStatus === "approved";
  const verificationStatus = isApproved ? "approved" : rawStatus || "not_submitted";
  // All pass-out years remain eligible once verified.
  const graduationExpired = false;

  if (graduationExpired) {
    return {
      role: "student",
      verificationStatus,
      isVerified: false,
      graduationExpired: true,
      canOpenDetails: false,
      canSaveInternships: false,
      canViewSavedInternships: false,
      canUseChats: false,
      canSwipeDiscover: false,
      blockCode: "GRADUATION_EXPIRED",
      discoveryBlockCode: "GRADUATION_EXPIRED",
      blockMessage:
        "Your confirmed graduation year has passed. Contact support or request an admin review to update it.",
    };
  }

  const hasProfileDetails = Boolean(
    "name" in user ||
      "college" in user ||
      "course" in user ||
      "branch" in user ||
      "skills" in user ||
      "resumeUrl" in user
  );
  const completionPercentage = hasProfileDetails
    ? calculateStudentProfileCompletion(user)
    : typeof user.completionPercentage === "number"
    ? user.completionPercentage
    : 100;
  const missingFields = hasProfileDetails ? getMissingStudentProfileFields(user) : [];
  const profileComplete = completionPercentage >= 100 && missingFields.length === 0;

  if (isApproved && !profileComplete) {
    const preview = missingFields.slice(0, 4).join(", ");
    const suffix = missingFields.length > 4 ? ", and more" : "";
    const missingText = preview ? ` Missing: ${preview}${suffix}.` : "";
    return {
      role: "student",
      verificationStatus,
      isVerified: true,
      graduationExpired: false,
      canOpenDetails: false,
      canSaveInternships: false,
      canViewSavedInternships: false,
      canUseChats: false,
      canSwipeDiscover: true,
      blockCode: "PROFILE_INCOMPLETE",
      discoveryBlockCode: "PROFILE_INCOMPLETE",
      blockMessage: `Complete your student profile to 100% in Settings to unlock full internship details, applying, and chat (currently ${completionPercentage}%).${missingText}`,
    };
  }

  const canOpenDetails = isApproved;
  const canSwipeDiscover = true;

  return {
    role: "student",
    verificationStatus,
    isVerified: isApproved,
    graduationExpired: false,
    canOpenDetails,
    canSaveInternships: isApproved,
    canViewSavedInternships: isApproved,
    canUseChats: isApproved,
    canSwipeDiscover,
    blockCode: isApproved ? null : "VERIFICATION_REQUIRED",
    discoveryBlockCode: null,
    blockMessage: VERIFICATION_REMINDER_DESCRIPTION,
  };
}

export function resolveStudentActionGate({ eligibility, action } = {}) {
  if (!eligibility || eligibility.role !== "student") {
    return { blocked: false, banner: null };
  }

  const normalized = String(action || "").trim().toLowerCase();

  if (eligibility.graduationExpired || eligibility.blockCode === "GRADUATION_EXPIRED") {
    return {
      blocked: true,
      banner: {
        code: "GRADUATION_EXPIRED",
        title: "Graduation eligibility ended",
        message:
          eligibility.blockMessage ||
          "Your confirmed graduation year has passed. Contact support or request an admin review to update it.",
        ctaLabel: "Contact Support",
        href: "/help",
      },
    };
  }

  if (normalized === "details" || normalized === "view") {
    if (!eligibility.canOpenDetails) {
      return {
        blocked: true,
        banner: {
          code: eligibility.blockCode || "VERIFICATION_REQUIRED",
          title: "Student Verification Needed",
          message: VERIFICATION_REMINDER_DESCRIPTION,
          ctaLabel: "Verify Profile",
          href: "/verification",
        },
      };
    }
    return { blocked: false, banner: null };
  }

  if (normalized === "saved" || normalized === "save") {
    if (!eligibility.canSaveInternships) {
      return {
        blocked: true,
        banner: {
          code: "VERIFICATION_REQUIRED",
          title: "Verification required to save internships",
          message:
            eligibility.blockMessage ||
            "Complete and get approved for student ID verification before saving internships.",
          ctaLabel: "Verify Profile",
          href: "/verification",
        },
      };
    }
    return { blocked: false, banner: null };
  }

  if (
    normalized === "accepted" ||
    normalized === "rejected" ||
    normalized === "right" ||
    normalized === "left" ||
    normalized === "skipped"
  ) {
    return { blocked: false, banner: null };
  }

  return { blocked: false, banner: null };
}

/**
 * Filter internship-action entries down to valid saved internships matching an optional search query.
 */
export function filterSavedInternshipActions(actions = [], searchQuery = "") {
  const list = Array.isArray(actions) ? actions : [];
  const query = String(searchQuery || "").trim().toLowerCase();

  return list.filter((item) => {
    if (!item?.saved || !item?.internship || typeof item.internship !== "object") {
      return false;
    }
    if (!query) return true;
    const intern = item.internship;
    const role = String(intern.role || "").toLowerCase();
    const company = String(intern.company || "").toLowerCase();
    const skills = Array.isArray(intern.skills) ? intern.skills : [];
    return (
      role.includes(query) ||
      company.includes(query) ||
      skills.some((skill) => String(skill || "").toLowerCase().includes(query))
    );
  });
}

/**
 * Resolve page-level access state for /student/saved so guests, non-students,
 * and unverified or graduation-expired students are guarded consistently.
 */
export function resolveSavedPageAccess({
  authResolved = false,
  hasSession = false,
  user = null,
  eligibility = null,
  gateError = null,
} = {}) {
  if (!authResolved) {
    return { status: "checking", expired: false, code: null, message: "" };
  }

  if (!hasSession || !user) {
    return { status: "redirect_login", redirectTo: "/login" };
  }

  const role = String(user.role || user.user?.role || "").trim().toLowerCase();
  if (role && role !== "student") {
    return { status: "redirect_role", role };
  }

  const effectiveEligibility = eligibility || deriveStudentEligibilityFromUser(user);
  if (gateError || !effectiveEligibility?.canViewSavedInternships) {
    const expired = Boolean(
      gateError?.code === "GRADUATION_EXPIRED" || effectiveEligibility?.graduationExpired
    );
    return {
      status: "blocked",
      expired,
      code: gateError?.code || effectiveEligibility?.blockCode || "VERIFICATION_REQUIRED",
      message: expired
        ? gateError?.message ||
          effectiveEligibility?.blockMessage ||
          "Your confirmed graduation year has passed. Contact support or request an admin review to update it."
        : "Verify your student profile to save internships and view your saved list. You can still browse open internships while verification is incomplete or pending.",
    };
  }

  return { status: "allowed", expired: false, code: null, message: "" };
}
