/**
 * Role-specific configuration and payload builders for /settings.
 * Used by the Settings UI and verified directly by automated tests.
 */

export const SETTINGS_TAB_DEFS = [
  { id: "profile", label: "Profile Info" },
  { id: "security", label: "Account & Security" },
  { id: "notifications", label: "Notifications" },
  { id: "privacy", label: "Privacy" },
];

export const STUDENT_EXPERIENCE_LEVELS = [
  "Student",
  "Fresher",
  "Freelancer",
  "Personal Projects",
  "Internship Experience",
  "Entry-level",
  "Experienced",
];

export function parseCommaSeparatedInterests(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  }
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatInterestsInput(interests) {
  return parseCommaSeparatedInterests(interests).join(", ");
}

const VALID_SKILL_LEVELS = new Set(["beginner", "intermediate", "advanced", "expert"]);

export function normalizeSkillLevel(level) {
  const normalized = typeof level === "string" ? level.trim().toLowerCase() : "";
  return VALID_SKILL_LEVELS.has(normalized) ? normalized : "intermediate";
}

export function normalizeOptionalWebUrl(value, label = "URL") {
  const trimmed = String(value || "").trim();
  if (!trimmed) return { isValid: true, value: "" };
  if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) {
    return { isValid: false, error: `Enter a valid ${label} without spaces.` };
  }
  const hasExplicitScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed);
  if (hasExplicitScheme && !/^https?:\/\//i.test(trimmed)) {
    return { isValid: false, error: `Enter a valid ${label} starting with https:// or http://.` };
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) {
      return { isValid: false, error: `Enter a valid ${label} starting with https:// or http://.` };
    }
    if (parsed.hostname !== "localhost" && !parsed.hostname.includes(".")) {
      return { isValid: false, error: `Enter a valid ${label} starting with https:// or http://.` };
    }
    return { isValid: true, value: candidate };
  } catch {
    return { isValid: false, error: `Enter a valid ${label} starting with https:// or http://.` };
  }
}

export function toSettingsDateInput(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function mapUserToSettingsProfile(user = {}, parsedPhone = { countryCode: "+91", phoneNumber: "" }) {
  return {
    name: user.name || "",
    username: user.username || "",
    email: user.email || "",
    college: user.college || user.collegeProfile?.collegeName || "",
    course: user.course || "",
    branch: user.branch || "",
    department: user.branch || "",
    gradYear: user.graduationYear ? user.graduationYear.toString() : "",
    experienceLevel: user.experienceLevel || "",
    openToWorkMessage: user.openToWorkMessage || "",
    headline: user.headline || "",
    phone: user.phone || "",
    phoneCountryCode: parsedPhone.countryCode,
    phoneNumber: parsedPhone.phoneNumber,
    location: user.location || "",
    bio: user.bio || "",
    portfolioUrl: user.portfolioUrl || "",
    github: user.githubUrl || user.github || "",
    linkedin: user.linkedinUrl || user.linkedin || "",
    profileIcon: user.profileIcon || user.avatarUrl || user.companyProfile?.logo || "",
    resumeUrl: user.resumeUrl || "",
    skills: Array.isArray(user.skills)
      ? user.skills.map((skill) => ({
          name: typeof skill === "string" ? skill : skill?.name || "",
          level: normalizeSkillLevel(typeof skill === "object" && skill ? skill.level : "intermediate"),
        }))
      : [],
    interests: formatInterestsInput(user.interests),
    projects: Array.isArray(user.projects)
      ? user.projects.map((project) => ({
          id: project?.id || "",
          title: project?.title || "",
          description: project?.description || "",
          tags: Array.isArray(project?.tags)
            ? project.tags.join(", ")
            : typeof project?.tags === "string"
              ? project.tags
              : "",
          verified: Boolean(project?.verified),
          repoUrl: project?.repoUrl || "",
          liveUrl: project?.liveUrl || "",
        }))
      : [],
    certifications: Array.isArray(user.certifications)
      ? user.certifications.map((item) => ({
          name: item?.name || "",
          issuingOrganization: item?.issuingOrganization || "",
          validationDate: toSettingsDateInput(item?.validationDate),
        }))
      : [],
    achievements: Array.isArray(user.achievements)
      ? user.achievements.map((item) => ({
          achievement: item?.achievement || "",
          year: item?.year ? String(item.year) : "",
        }))
      : [],
    // Company fields
    companyName: user.companyProfile?.companyName || user.name || "",
    tagline: user.companyProfile?.tagline || user.headline || "",
    industryType: user.companyProfile?.industryType || "",
    companySize: user.companyProfile?.companySize || "",
    website: user.companyProfile?.website || "",
    companyLinkedin: user.companyProfile?.linkedin || "",
    aboutCompany: user.companyProfile?.aboutCompany || user.bio || "",
    // College fields
    collegeName: user.collegeProfile?.collegeName || user.name || "",
    collegeType: user.collegeProfile?.collegeType || "",
    collegeWebsite: user.collegeProfile?.website || "",
    collegeLinkedin: user.collegeProfile?.linkedin || "",
    aboutCollege: user.collegeProfile?.aboutCollege || user.bio || "",
  };
}

const ROLE_CONFIGS = {
  admin: {
    role: "admin",
    headerSubtitle: "Manage your administrator profile, security controls, and platform alerts",
    profileBadgeLabel: "Platform Administrator",
    securitySubtitle: "Update your password to keep your administrator account secure",
    visibleTabs: ["profile", "security", "notifications"],
    notificationOptions: [
      {
        key: "securityAlerts",
        title: "Security & Account Alerts",
        desc: "Alerts for sign-ins, password updates, and 2FA or active-session changes.",
      },
      {
        key: "adminAccessRequests",
        title: "Admin Access Requests",
        desc: "Notifications when new administrator access applications await review.",
      },
      {
        key: "verificationReviews",
        title: "Verification Reviews",
        desc: "Updates when student or institution credentials enter the verification queue.",
      },
      {
        key: "supportTickets",
        title: "Support Tickets",
        desc: "Alerts when new support tickets are submitted or reopened.",
      },
    ],
  },
  company: {
    role: "company",
    headerSubtitle: "Manage your company details, security controls, and recruiting alerts",
    profileBadgeLabel: "Company Partner",
    securitySubtitle: "Update your password to keep your company account secure",
    visibleTabs: ["profile", "security", "notifications"],
    notificationOptions: [
      {
        key: "applicationUpdates",
        title: "Applicant Submissions",
        desc: "Get notified when students apply to your posted internships.",
      },
      {
        key: "recruiterMessages",
        title: "Candidate Messages",
        desc: "Receive immediate notification when applicants or students reply in Chats.",
      },
      {
        key: "securityAlerts",
        title: "Security & Account Alerts",
        desc: "Alerts for sign-ins, password updates, and 2FA or active-session events.",
      },
      {
        key: "marketingEmails",
        title: "Platform Announcements",
        desc: "Updates about hiring tools and campus recruiting events.",
      },
    ],
  },
  college: {
    role: "college",
    headerSubtitle: "Manage your institution details, security controls, and placement alerts",
    profileBadgeLabel: "Institution Representative",
    securitySubtitle: "Update your password to keep your institution account secure",
    visibleTabs: ["profile", "security", "notifications"],
    notificationOptions: [
      {
        key: "applicationUpdates",
        title: "Placement & Internship Updates",
        desc: "Get notified about student placement drives and internship opportunities.",
      },
      {
        key: "verificationReviews",
        title: "Institution Verification Updates",
        desc: "Updates on campus accreditation and student credential reviews.",
      },
      {
        key: "securityAlerts",
        title: "Security & Account Alerts",
        desc: "Alerts for sign-ins, password updates, and 2FA or active-session events.",
      },
      {
        key: "marketingEmails",
        title: "Platform Announcements",
        desc: "Updates about campus partnerships and ecosystem initiatives.",
      },
    ],
  },
  student: {
    role: "student",
    headerSubtitle: "Manage your student profile preferences, security, and notification alerts",
    profileBadgeLabel: "Student Account",
    securitySubtitle: "Update your password to keep your student account secure",
    visibleTabs: ["profile", "security", "notifications", "privacy"],
    notificationOptions: [
      {
        key: "applicationUpdates",
        title: "Application Status Alerts",
        desc: "Get notified when an employer reviews, shortlists, or schedules an interview.",
      },
      {
        key: "recruiterMessages",
        title: "Direct Chat Messages",
        desc: "Receive immediate notification when recruiters or peers message you.",
      },
      {
        key: "weeklyInternshipsDigest",
        title: "Weekly Internships Digest",
        desc: "A curated weekly email of top internships matching your verified skills.",
      },
      {
        key: "marketingEmails",
        title: "Platform Announcements",
        desc: "Updates about new platform features, hackathons, and webinars.",
      },
    ],
  },
};

export function normalizeSettingsRole(role) {
  const normalized = String(role || "").trim().toLowerCase();
  return ROLE_CONFIGS[normalized] ? normalized : "student";
}

export function getSettingsConfigForRole(role) {
  const normalized = normalizeSettingsRole(role);
  const config = ROLE_CONFIGS[normalized];
  return {
    ...config,
    tabs: SETTINGS_TAB_DEFS.filter((t) => config.visibleTabs.includes(t.id)),
  };
}

export function buildProfileUpdatePayload(role, profileState = {}) {
  const normalized = normalizeSettingsRole(role);

  if (normalized === "admin") {
    return {
      name: (profileState.name || "").trim(),
    };
  }

  if (normalized === "company") {
    const companyName = (profileState.companyName || profileState.name || "").trim();
    return {
      name: companyName,
      phone: profileState.phone || "",
      location: profileState.location || "",
      companyProfile: {
        companyName,
        tagline: profileState.tagline || "",
        industryType: profileState.industryType || "",
        companySize: profileState.companySize || "",
        website: profileState.website || "",
        linkedin: profileState.companyLinkedin || "",
        aboutCompany: profileState.aboutCompany || "",
      },
    };
  }

  if (normalized === "college") {
    const collegeName = (profileState.collegeName || profileState.name || "").trim();
    return {
      name: collegeName,
      headline: profileState.headline || "",
      phone: profileState.phone || "",
      location: profileState.location || "",
      collegeProfile: {
        collegeName,
        collegeType: profileState.collegeType || "",
        website: profileState.collegeWebsite || "",
        linkedin: profileState.collegeLinkedin || "",
        aboutCollege: profileState.aboutCollege || "",
      },
    };
  }

  // Student
  const cleanTags = (tags) =>
    Array.isArray(tags)
      ? tags.map((tag) => String(tag || "").trim()).filter(Boolean)
      : String(tags || "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);

  const normalizedPortfolio = normalizeOptionalWebUrl(profileState.portfolioUrl).value || String(profileState.portfolioUrl || "").trim();
  const normalizedGithub =
    normalizeOptionalWebUrl(profileState.githubUrl ?? profileState.github).value ||
    String((profileState.githubUrl ?? profileState.github) || "").trim();
  const normalizedLinkedin =
    normalizeOptionalWebUrl(profileState.linkedinUrl ?? profileState.linkedin).value ||
    String((profileState.linkedinUrl ?? profileState.linkedin) || "").trim();

  const cleanUsername = String(profileState.username || "").trim().replace(/^@+/, "").toLowerCase();

  const studentPayload = {
    name: (profileState.name || "").trim(),
    ...(cleanUsername ? { username: cleanUsername } : {}),
    headline: profileState.headline || "",
    college: profileState.college || "",
    course: profileState.course ?? "",
    branch: profileState.branch ?? (profileState.department || ""),
    department: profileState.department ?? (profileState.branch || profileState.course || ""),
    location: profileState.location || "",
    experienceLevel: profileState.experienceLevel || "",
    openToWorkMessage: profileState.openToWorkMessage || "",
    phone: profileState.phone || "",
    bio: profileState.bio || "",
    resumeUrl: profileState.resumeUrl || "",
    portfolioUrl: normalizedPortfolio,
    githubUrl: normalizedGithub,
    linkedinUrl: normalizedLinkedin,
    github: normalizedGithub,
    linkedin: normalizedLinkedin,
  };

  if (profileState.interests !== undefined) {
    studentPayload.interests = parseCommaSeparatedInterests(profileState.interests);
  }

  const gradYearLocked = Boolean(profileState.graduationYearLocked);
  const rawGradYear = profileState.graduationYear ?? profileState.gradYear;
  const trimmedGradYear =
    rawGradYear !== undefined && rawGradYear !== null ? String(rawGradYear).trim() : "";
  if (!gradYearLocked && trimmedGradYear !== "") {
    studentPayload.graduationYear = Number(trimmedGradYear);
  }

  if (Array.isArray(profileState.skills)) {
    studentPayload.skills = profileState.skills
      .filter((s) => s && String(s.name || "").trim())
      .map((s) => ({
        name: String(s.name).trim(),
        level: normalizeSkillLevel(s.level),
      }));
  }

  if (Array.isArray(profileState.projects)) {
    studentPayload.projects = profileState.projects
      .filter((p) => p && String(p.title || "").trim())
      .map((p) => ({
        ...(p.id ? { id: String(p.id).trim() } : {}),
        title: String(p.title).trim(),
        description: String(p.description || "").trim(),
        tags: cleanTags(p.tags),
        repoUrl: normalizeOptionalWebUrl(p.repoUrl).value || String(p.repoUrl || "").trim(),
        liveUrl: normalizeOptionalWebUrl(p.liveUrl).value || String(p.liveUrl || "").trim(),
        verified: Boolean(p.verified),
      }));
  }

  if (Array.isArray(profileState.certifications)) {
    studentPayload.certifications = profileState.certifications
      .filter((c) => c && String(c.name || "").trim())
      .map((c) => ({
        name: String(c.name).trim(),
        issuingOrganization: String(c.issuingOrganization || "").trim(),
        validationDate: c.validationDate || null,
      }));
  }

  if (Array.isArray(profileState.achievements)) {
    studentPayload.achievements = profileState.achievements
      .filter((a) => a && String(a.achievement || "").trim())
      .map((a) => {
        const rawYear = a.year !== undefined && a.year !== null ? String(a.year).trim() : "";
        const numericYear = rawYear !== "" ? Number(rawYear) : null;
        return {
          achievement: String(a.achievement).trim(),
          year: numericYear !== null && Number.isInteger(numericYear) ? numericYear : null,
        };
      });
  }

  return studentPayload;
}

export function buildNotificationUpdatePayload(role, notifsState = {}) {
  const { notificationOptions } = getSettingsConfigForRole(role);
  const allowedKeys = notificationOptions.map((item) => item.key);
  const filtered = {};
  for (const key of allowedKeys) {
    filtered[key] = Boolean(notifsState[key]);
  }
  return {
    notificationPreferences: filtered,
  };
}
