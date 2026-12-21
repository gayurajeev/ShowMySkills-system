"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  User,
  Shield,
  Bell,
  Lock,
  Globe,
  Save,
  CheckCircle2,
  AlertCircle,
  Building2,
  GraduationCap,
  ShieldCheck,
  Camera,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  Plus,
  LogOut,
  MonitorSmartphone,
  ExternalLink,
  Upload,
  Clock,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import SelectWithOther from "@/components/SelectWithOther";
import {
  COURSE_OPTIONS,
  getBranchesForCourse,
  GRADUATION_YEARS,
  POPULAR_SKILLS,
  POPULAR_INTERESTS,
} from "@/config/academicOptions";
import ProfileImageEditor from "@/components/ProfileImageEditor";
import { detectHumanFaceInImageUrl } from "@/lib/faceDetection";
import ResumeManager from "@/components/ResumeManager";
import {
  authService,
  apiRequest,
  peopleService,
  uploadService,
  verificationService,
} from "@/services/apiClient";
import {
  canStudentSubmitVerification,
  getVerificationStatusMeta,
  validateStudentIdFile,
} from "@/features/verification/verificationUtils.mjs";
import { getUserRole, useAuth } from "@/hooks/useAuth";
import {
  getSettingsConfigForRole,
  buildProfileUpdatePayload,
  buildNotificationUpdatePayload,
  mapUserToSettingsProfile,
  normalizeOptionalWebUrl,
  STUDENT_EXPERIENCE_LEVELS,
} from "@/features/settings/roleSettingsConfig.mjs";
import {
  DEFAULT_PHONE_COUNTRY_CODE,
  PHONE_COUNTRY_CODES,
  parseProfilePhone,
  validateAndFormatProfilePhone,
  calculateStudentProfileCompletion,
  getMissingStudentProfileFields,
  formatMissingFieldWithWeight,
} from "@/features/profile/profileUtils.mjs";

const CompletionTag = ({ weight, completed }) => {
  if (!weight) {
    return (
      <span className="ml-1.5 inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500">
        Optional
      </span>
    );
  }
  return (
    <span
      className={`ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        completed
          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
          : "bg-amber-50 text-amber-700 border border-amber-200"
      }`}
    >
      {completed ? "✓ " : "* "}Required (+{weight}%)
    </span>
  );
};

const TAB_ICONS = {
  profile: User,
  security: Shield,
  notifications: Bell,
  privacy: Globe,
};

function syncCachedUser(updatedUser) {
  if (!updatedUser || typeof window === "undefined") return;
  try {
    const rawUser = localStorage.getItem("user");
    const parsed = rawUser ? JSON.parse(rawUser) : {};
    const merged = { ...parsed, ...updatedUser };
    if (parsed.companyProfile || updatedUser.companyProfile) {
      merged.companyProfile = {
        ...(parsed.companyProfile || {}),
        ...(updatedUser.companyProfile || {}),
      };
    }
    delete merged.password;
    delete merged.refreshTokens;
    delete merged.emailVerificationOtp;
    delete merged.passwordResetOtp;
    localStorage.setItem("user", JSON.stringify(merged));
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("user-updated", { detail: merged }));
  } catch {}
}

export default function SettingsPage() {
  const { user: authUser, authResolved } = useAuth();
  const [activeTab, setActiveTab] = useState("profile");
  const [feedback, setFeedback] = useState(null); // { type: "success" | "error", text: string }
  const [saving, setSaving] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState("");

  const [role, setRole] = useState(null);
  const [activeSessionCount, setActiveSessionCount] = useState(null);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [studentPhoneError, setStudentPhoneError] = useState("");
  const [studentGradYearError, setStudentGradYearError] = useState("");
  const [customInterestMode, setCustomInterestMode] = useState(false);
  const [customInterestInput, setCustomInterestInput] = useState("");
  const [collegeOptions, setCollegeOptions] = useState([]);

  // Unified form state across roles (only role-relevant fields are rendered & sent)
  const [profile, setProfile] = useState({
    name: "",
    username: "",
    email: "",
    headline: "",
    college: "",
    course: "",
    branch: "",
    department: "",
    gradYear: "",
    experienceLevel: "",
    openToWorkMessage: "",
    phone: "",
    phoneCountryCode: DEFAULT_PHONE_COUNTRY_CODE,
    phoneNumber: "",
    location: "",
    bio: "",
    portfolioUrl: "",
    github: "",
    linkedin: "",
    profileIcon: "",
    resumeUrl: "",
    skills: [],
    interests: "",
    projects: [],
    certifications: [],
    achievements: [],
    // Company fields
    companyName: "",
    tagline: "",
    industryType: "",
    companySize: "",
    website: "",
    companyLinkedin: "",
    aboutCompany: "",
    // College fields
    collegeName: "",
    collegeType: "",
    collegeWebsite: "",
    collegeLinkedin: "",
    aboutCollege: "",
  });

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [avatarSuccess, setAvatarSuccess] = useState("");
  const avatarInput = useRef(null);
  const [avatarEditorFile, setAvatarEditorFile] = useState(null);

  // Student identity verification state
  const [verificationStatus, setVerificationStatus] = useState("not_submitted");
  const [latestVerificationReq, setLatestVerificationReq] = useState(null);
  const [hasExistingCollegeIdDoc, setHasExistingCollegeIdDoc] = useState(false);
  const [graduationYearVerified, setGraduationYearVerified] = useState(false);
  const [idCardFile, setIdCardFile] = useState(null);
  const [idVerificationError, setIdVerificationError] = useState("");
  const [idVerificationSuccess, setIdVerificationSuccess] = useState("");
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const idCameraInputRef = useRef(null);
  const idFileUploadInputRef = useRef(null);

  // Security form state
  const [passwords, setPasswords] = useState({
    current: "",
    newPass: "",
    confirmPass: "",
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [twoFactor, setTwoFactor] = useState(false);
  const [factorChallenge, setFactorChallenge] = useState(null);
  const [factorCode, setFactorCode] = useState("");
  const [factorBusy, setFactorBusy] = useState(false);

  // Notification toggles
  const [notifs, setNotifs] = useState({
    applicationUpdates: true,
    recruiterMessages: true,
    weeklyInternshipsDigest: true,
    marketingEmails: false,
    securityAlerts: true,
    adminAccessRequests: true,
    verificationReviews: true,
    supportTickets: true,
  });

  // Student privacy toggles
  const [privacy, setPrivacy] = useState({
    publicProfile: true,
    showScoresToRecruiters: true,
    allowDirectMessages: true,
    showPhoneNumber: true,
    showPhoneInPortfolio: true,
    showResumeInPortfolio: true,
  });

  const showBanner = (text, type = "success") => {
    setFeedback({ text, type });
    if (type !== "error") {
      setTimeout(() => {
        setFeedback((current) => (current?.text === text ? null : current));
      }, 4500);
    }
  };

  const getInitials = (name) => {
    if (!name || !name.trim()) return "U";
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  };

  useEffect(() => {
    const resolvedFromHook = getUserRole(authUser);
    if (resolvedFromHook && !role) {
      setRole(resolvedFromHook);
    }
  }, [authUser, role]);

  const loadProfileFromServer = async (isMountedCheck = () => true) => {
    setLoadingProfile(true);
    setProfileLoadError("");
    try {
      const res = await apiRequest("/auth/me", "GET");
      const user = res?.data;
      if (!isMountedCheck()) return;
      if (!res || res.success !== true || !user || typeof user !== "object") {
        throw new Error(res?.message || "Could not load your saved profile details.");
      }

      const detectedRole = getUserRole(user) || "student";
      setRole(detectedRole);
      if (typeof user.activeSessionCount === "number") {
        setActiveSessionCount(user.activeSessionCount);
      }

      const parsedPhone = parseProfilePhone(user.phone);
      setProfile(() => mapUserToSettingsProfile(user, parsedPhone));
      setProfileIcon(user.profileIcon || user.avatarUrl || "");
      syncCachedUser(user);

      if (user.notificationPreferences) {
        setNotifs((prev) => ({ ...prev, ...user.notificationPreferences }));
      }
      if (user.privacyPreferences) {
        setPrivacy((prev) => ({ ...prev, ...user.privacyPreferences }));
      }
      if (detectedRole === "student") {
        const lockedFromUser = Boolean(
          user.graduationYearVerified ||
            user.collegeIdVerified ||
            user.studentVerificationStatus === "approved"
        );
        setHasExistingCollegeIdDoc(Boolean(user.hasCollegeIdDocument));
        setGraduationYearVerified(lockedFromUser);
        setVerificationStatus(user.studentVerificationStatus || "not_submitted");

        verificationService
          .getMyStatus()
          .then((statusRes) => {
            if (!isMountedCheck() || !statusRes?.success || !statusRes.data) return;
            setVerificationStatus(statusRes.data.status || "not_submitted");
            setLatestVerificationReq(statusRes.data.latestRequest || null);
            setHasExistingCollegeIdDoc(Boolean(statusRes.data.hasCollegeIdDocument));
            setGraduationYearVerified(
              Boolean(
                statusRes.data.graduationYearVerified ||
                  statusRes.data.status === "approved" ||
                  lockedFromUser
              )
            );
          })
          .catch(() => {});
      }
    } catch (err) {
      if (!isMountedCheck()) return;
      const msg =
        err?.message || "Unable to load your saved profile details. Please try again.";
      setProfileLoadError(msg);
      showBanner(msg, "error");
    } finally {
      if (isMountedCheck()) setLoadingProfile(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    loadProfileFromServer(() => isMounted);
    peopleService.listColleges().then((list) => {
      if (isMounted && Array.isArray(list)) {
        setCollegeOptions(
          list.map((item) =>
            typeof item === "string"
              ? { value: item, label: item }
              : {
                  value: item.name,
                  label: item.shortName ? `${item.name} (${item.shortName})` : item.name,
                }
          )
        );
      }
    }).catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const effectiveRole = role || getUserRole(authUser) || (authResolved ? "student" : null);
  const roleConfig = getSettingsConfigForRole(effectiveRole || "student");

  const hasStudentPhone = Boolean(String(profile.phoneNumber || "").trim());
  const hasStudentResume = Boolean(String(profile.resumeUrl || "").trim());
  const isGooglePhoto = /googleusercontent\.com/i.test(String(profile.profileIcon || ""));
  const hasStudentPhoto =
    Boolean(String(profile.profileIcon || "").trim()) &&
    authUser?.profilePhotoFaceVerified !== false &&
    (!isGooglePhoto || authUser?.profilePhotoFaceVerified === true);
  const liveStudentProfile = {
    name: profile.name,
    username: profile.username,
    headline: profile.headline,
    email: profile.email,
    phone: hasStudentPhone ? `${profile.phoneCountryCode || ""}${profile.phoneNumber}`.trim() : "",
    location: profile.location,
    college: profile.college,
    course: profile.course,
    branch: profile.branch,
    graduationYear: Number(profile.gradYear) || 0,
    experienceLevel: profile.experienceLevel,
    profileIcon: profile.profileIcon,
    profilePhotoFaceVerified: authUser?.profilePhotoFaceVerified,
    resumeUrl: profile.resumeUrl,
  };
  const liveStudentCompletion = effectiveRole === "student" ? calculateStudentProfileCompletion(liveStudentProfile) : 100;
  const liveMissingStudentFields = effectiveRole === "student" ? getMissingStudentProfileFields(liveStudentProfile) : [];

  // Ensure activeTab is valid whenever role changes
  useEffect(() => {
    if (effectiveRole && !roleConfig.visibleTabs.includes(activeTab)) {
      setActiveTab("profile");
    }
  }, [effectiveRole, activeTab, roleConfig.visibleTabs]);

  const handleSelectVerificationFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIdVerificationError("");
    setIdVerificationSuccess("");
    const validation = validateStudentIdFile(file);
    if (!validation.valid) {
      setIdVerificationError(validation.error);
      setIdCardFile(null);
      return;
    }
    setIdCardFile(file);
  };

  const handleSubmitStudentVerification = async () => {
    setIdVerificationError("");
    setIdVerificationSuccess("");

    if (!canStudentSubmitVerification(verificationStatus, latestVerificationReq)) {
      setIdVerificationError("Your verification request cannot be resubmitted in its current state.");
      return;
    }

    if (!idCardFile && !latestVerificationReq?.hasDocument && !hasExistingCollegeIdDoc) {
      setIdVerificationError("Take a photo or upload a scan of your student ID card first.");
      return;
    }

    setSubmittingVerification(true);
    try {
      const formData = new FormData();
      formData.append("type", "College ID Document");
      formData.append("institution", (profile.college || "").trim());
      formData.append("department", (profile.department || "").trim());
      if (!graduationYearVerified && profile.gradYear) {
        formData.append("graduationYear", String(profile.gradYear).trim());
      }
      if (idCardFile) {
        formData.append("file", idCardFile);
      }

      const response = await verificationService.submit(formData);
      if (!response?.success) {
        throw new Error(response?.message || "Verification submission failed.");
      }

      setIdCardFile(null);
      setIdVerificationSuccess("Student ID verification submitted for admin review.");
      showBanner("Student ID verification submitted for admin review.");

      const statusRes = await verificationService.getMyStatus().catch(() => null);
      if (statusRes?.success && statusRes.data) {
        setVerificationStatus(statusRes.data.status || "pending");
        setLatestVerificationReq(statusRes.data.latestRequest || null);
        setHasExistingCollegeIdDoc(Boolean(statusRes.data.hasCollegeIdDocument));
        setGraduationYearVerified((current) =>
          Boolean(current || statusRes.data.graduationYearVerified || statusRes.data.status === "approved")
        );
      } else {
        setVerificationStatus("pending");
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("user-updated"));
      }
    } catch (err) {
      setIdVerificationError(err?.message || "Could not submit verification request.");
    } finally {
      setSubmittingVerification(false);
    }
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setAvatarError("Invalid file format. Only JPEG, PNG, and WebP images are allowed.");
      setAvatarSuccess("");
      if (avatarInput.current) avatarInput.current.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setAvatarError("File size exceeds 5MB limit.");
      setAvatarSuccess("");
      if (avatarInput.current) avatarInput.current.value = "";
      return;
    }

    setAvatarSuccess("");
    setAvatarEditorFile(file);
  };

  const handleAvatarUpload = handleAvatarChange;
  const setProfileIcon = (avatarUrl) => setProfile((prev) => ({ ...prev, profileIcon: avatarUrl }));

  const handleAvatarApply = async (file) => {
    setAvatarError("");
    setAvatarUploading(true);
    try {
      const isCompany = effectiveRole === "company";
      const res = isCompany
        ? await uploadService.uploadCompanyLogo(file)
        : await uploadService.uploadAvatar(file);
      const avatarUrl = res?.data?.url || res?.url;
      const fileId = res?.data?.fileId || null;
      const completionUpdate =
        res?.data?.completionPercentage !== undefined
          ? { completionPercentage: res.data.completionPercentage }
          : {};
      if (avatarUrl) {
        setProfileIcon(avatarUrl);
        syncCachedUser(
          isCompany
            ? {
                profileIcon: avatarUrl,
                ...(fileId ? { profileIconFileId: fileId } : {}),
                ...completionUpdate,
                companyProfile: {
                  logo: avatarUrl,
                  ...(fileId ? { logoFileId: fileId } : {}),
                },
              }
            : {
                profileIcon: avatarUrl,
                profilePhotoFaceVerified: true,
                ...(fileId ? { profileIconFileId: fileId } : {}),
                ...completionUpdate,
              }
        );
        setAvatarSuccess(
          isCompany ? "Company logo updated successfully!" : "Profile photo updated successfully!"
        );
        setTimeout(() => setAvatarSuccess(""), 3000);
        setAvatarEditorFile(null);
      } else {
        throw new Error("Upload did not return a valid URL");
      }
    } catch (err) {
      const message = err?.message || "Failed to upload profile photo";
      setAvatarError(message);
      throw new Error(message);
    } finally {
      setAvatarUploading(false);
      if (avatarInput.current) avatarInput.current.value = "";
    }
  };

  useEffect(() => {
    const needsGoogleFaceCheck =
      authUser?.profilePhotoFaceVerified === false ||
      (/googleusercontent\.com/i.test(String(profile.profileIcon || "")) &&
        authUser?.profilePhotoFaceVerified !== true);
    if (
      effectiveRole !== "student" ||
      !authUser ||
      !needsGoogleFaceCheck ||
      !profile.profileIcon
    ) {
      return;
    }
    let active = true;
    detectHumanFaceInImageUrl(profile.profileIcon).then(async (result) => {
      if (!active) return;
      if (result.hasFace) {
        try {
          const updated = await authService.updateProfile({ profilePhotoFaceVerified: true });
          const nextUser = updated?.data || updated;
          if (active && nextUser) {
            syncCachedUser({
              profilePhotoFaceVerified: true,
              ...(nextUser.completionPercentage !== undefined
                ? { completionPercentage: nextUser.completionPercentage }
                : {}),
            });
          }
        } catch {}
      } else {
        setAvatarError(
          "Your Google profile photo does not show a clear human face. Please upload a real photo of yourself to reach 100% profile completion."
        );
      }
    });
    return () => {
      active = false;
    };
  }, [effectiveRole, authUser, profile.profileIcon]);

  const handleRemoveAvatar = async () => {
    setAvatarError("");
    setAvatarSuccess("");
    setAvatarUploading(true);
    try {
      const isCompany = effectiveRole === "company";
      const removeRes = await apiRequest(isCompany ? "/upload/logo" : "/upload/avatar", "DELETE");
      const completionUpdate =
        removeRes?.data?.completionPercentage !== undefined
          ? { completionPercentage: removeRes.data.completionPercentage }
          : {};
      setProfile((prev) => ({ ...prev, profileIcon: "" }));
      syncCachedUser(
        isCompany
          ? {
              profileIcon: null,
              profileIconFileId: null,
              ...completionUpdate,
              companyProfile: {
                logo: "",
                logoFileId: null,
              },
            }
          : {
              profileIcon: null,
              profileIconFileId: null,
              profilePhotoFaceVerified: false,
              ...completionUpdate,
            }
      );
      setAvatarSuccess(isCompany ? "Company logo removed." : "Profile photo removed.");
      setTimeout(() => setAvatarSuccess(""), 3000);
    } catch (err) {
      setAvatarError(err?.message || "Failed to remove photo");
    } finally {
      setAvatarUploading(false);
      if (avatarInput.current) avatarInput.current.value = "";
    }
  };

  const updateProfileRow = (field, index, key, value) => {
    setProfile((current) => ({
      ...current,
      [field]: current[field].map((row, rowIndex) =>
        rowIndex === index ? { ...row, [key]: value } : row
      ),
    }));
  };

  const addProfileRow = (field, emptyRow) => {
    setProfile((current) => ({
      ...current,
      [field]: [...(current[field] || []), emptyRow],
    }));
  };

  const removeProfileRow = (field, index) => {
    setProfile((current) => ({
      ...current,
      [field]: current[field].filter((_, rowIndex) => rowIndex !== index),
    }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!effectiveRole) return;

    let profileToSave = profile;
    if (effectiveRole === "student") {
      setStudentPhoneError("");
      setStudentGradYearError("");
      const phoneValidation = validateAndFormatProfilePhone(
        profile.phoneCountryCode,
        profile.phoneNumber,
      );
      if (!phoneValidation.isValid) {
        setStudentPhoneError(phoneValidation.error);
        showBanner(phoneValidation.error, "error");
        return;
      }
      const year = String(profile.gradYear || "").trim();
      if (
        !graduationYearVerified &&
        year &&
        (!/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > 2200)
      ) {
        const gradErr = "Enter a valid four-digit graduation year.";
        setStudentGradYearError(gradErr);
        showBanner(gradErr, "error");
        return;
      }

      const portfolioCheck = normalizeOptionalWebUrl(profile.portfolioUrl, "Portfolio URL");
      if (!portfolioCheck.isValid) {
        showBanner(portfolioCheck.error, "error");
        return;
      }
      const githubCheck = normalizeOptionalWebUrl(profile.github, "GitHub URL");
      if (!githubCheck.isValid) {
        showBanner(githubCheck.error, "error");
        return;
      }
      const linkedinCheck = normalizeOptionalWebUrl(profile.linkedin, "LinkedIn URL");
      if (!linkedinCheck.isValid) {
        showBanner(linkedinCheck.error, "error");
        return;
      }

      const normalizedProjects = [];
      for (let i = 0; i < (profile.projects || []).length; i += 1) {
        const proj = profile.projects[i];
        const repoCheck = normalizeOptionalWebUrl(proj?.repoUrl, `Project ${i + 1} repository URL`);
        if (!repoCheck.isValid) {
          showBanner(repoCheck.error, "error");
          return;
        }
        const liveCheck = normalizeOptionalWebUrl(proj?.liveUrl, `Project ${i + 1} live URL`);
        if (!liveCheck.isValid) {
          showBanner(liveCheck.error, "error");
          return;
        }
        normalizedProjects.push({
          ...proj,
          repoUrl: repoCheck.value,
          liveUrl: liveCheck.value,
        });
      }

      profileToSave = {
        ...profile,
        phone: phoneValidation.value,
        portfolioUrl: portfolioCheck.value,
        github: githubCheck.value,
        linkedin: linkedinCheck.value,
        projects: normalizedProjects,
        graduationYear: profile.gradYear,
        graduationYearLocked: graduationYearVerified,
      };
    }

    const payload = buildProfileUpdatePayload(effectiveRole, profileToSave);
    if (!payload.name || !String(payload.name).trim()) {
      showBanner("Display name cannot be empty.", "error");
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest("/auth/me", "PUT", payload);
      const savedUser = res?.data;
      if (!res || res.success !== true || !savedUser || typeof savedUser !== "object") {
        throw new Error(
          res?.message || "Server did not confirm your profile update. Please try again."
        );
      }
      syncCachedUser(savedUser);
      if (savedUser.college) {
        const cleanCollege = String(savedUser.college).trim().replace(/\s+/g, " ");
        if (cleanCollege) {
          peopleService.addCollege({ name: cleanCollege }).then((res) => {
            if (Array.isArray(res?.data)) {
              setCollegeOptions(
                res.data.map((item) =>
                  typeof item === "string"
                    ? { value: item, label: item }
                    : {
                        value: item.name,
                        label: item.shortName ? `${item.name} (${item.shortName})` : item.name,
                      }
                )
              );
            }
          }).catch(() => {});
        }
      }
      setProfile((current) => ({
        ...current,
        ...mapUserToSettingsProfile(savedUser, parseProfilePhone(savedUser.phone)),
      }));
      if (effectiveRole === "student") {
        setGraduationYearVerified((current) =>
          Boolean(
            current ||
              savedUser.graduationYearVerified ||
              savedUser.collegeIdVerified ||
              savedUser.studentVerificationStatus === "approved"
          )
        );
      }
      showBanner("Profile settings updated successfully!", "success");
    } catch (err) {
      showBanner(err?.message || "Failed to update profile settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSecurity = async (e) => {
    e.preventDefault();
    const hasPasswordInput = Boolean(
      passwords.current || passwords.newPass || passwords.confirmPass
    );

    if (hasPasswordInput) {
      if (!passwords.current || !passwords.newPass || !passwords.confirmPass) {
        showBanner("Please complete all password fields to change your password.", "error");
        return;
      }
      if (passwords.newPass.length < 6) {
        showBanner("New password must be at least 6 characters long.", "error");
        return;
      }
      if (passwords.newPass !== passwords.confirmPass) {
        showBanner("New password and confirmation do not match.", "error");
        return;
      }
    }

    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        ...(hasPasswordInput
          ? {
              currentPassword: passwords.current,
              newPassword: passwords.newPass,
              confirmPassword: passwords.confirmPass,
            }
          : {}),
      };
      const res = await authService.updateSettings(payload);
      syncCachedUser(res?.data);
      if (hasPasswordInput) {
        setPasswords({ current: "", newPass: "", confirmPass: "" });
      }
      showBanner(
        hasPasswordInput
          ? "Password and security settings updated successfully!"
          : "Security settings updated successfully!",
        "success"
      );
    } catch (err) {
      showBanner(err?.message || "Failed to update security settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingSessions(true);
    setFeedback(null);
    try {
      const res = await authService.revokeOtherSessions();
      if (typeof res?.data?.activeSessionCount === "number") {
        setActiveSessionCount(res.data.activeSessionCount);
      } else {
        setActiveSessionCount(1);
      }
      showBanner(
        res?.message || "All other active sessions have been signed out.",
        "success"
      );
    } catch (err) {
      showBanner(err?.message || "Failed to revoke other active sessions.", "error");
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleSignOutThisDevice = async () => {
    await authService.logout();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  };

  useEffect(() => {
    if (!effectiveRole) return;
    let active = true;
    apiRequest("/auth/two-factor").then(({ data }) => {
      if (active) setTwoFactor(Boolean(data?.twoFactorEnabled));
    }).catch(() => {});
    return () => { active = false; };
  }, [effectiveRole]);

  const handleTwoFactor = async () => {
    if (factorBusy) return;
    setFactorBusy(true);
    const enabled = factorChallenge?.enabled ?? !twoFactor;
    try {
      const response = await authService.updateTwoFactor(enabled, factorChallenge?.id, factorCode);
      if (response.data?.challengeId) {
        setFactorChallenge({ enabled, id: response.data.challengeId });
      } else {
        setTwoFactor(response.data.twoFactorEnabled);
        syncCachedUser(response.data);
        setFactorChallenge(null);
        setFactorCode("");
        showBanner(enabled ? "Two-factor authentication enabled." : "Two-factor authentication disabled.", "success");
      }
    } catch (error) {
      showBanner(error.message || "Could not verify the code.", "error");
    } finally {
      setFactorBusy(false);
    }
  };

  const handleSaveNotifications = async (e) => {
    e.preventDefault();
    if (!effectiveRole) return;

    setSaving(true);
    setFeedback(null);
    try {
      const payload = buildNotificationUpdatePayload(effectiveRole, notifs);
      const res = await authService.updateSettings(payload);
      syncCachedUser(res?.data || payload);
      showBanner("Notification preferences saved successfully!", "success");
    } catch (err) {
      showBanner(err?.message || "Failed to save notification preferences.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async (e) => {
    e.preventDefault();
    if (effectiveRole !== "student") return;

    setSaving(true);
    setFeedback(null);
    try {
      const payload = { privacyPreferences: privacy };
      const res = await authService.updateSettings(payload);
      syncCachedUser(res?.data || payload);
      showBanner("Privacy preferences saved successfully!", "success");
    } catch (err) {
      showBanner(err?.message || "Failed to save privacy preferences.", "error");
    } finally {
      setSaving(false);
    }
  };

  const displayName =
    effectiveRole === "company"
      ? profile.companyName || profile.name || "Company Account"
      : effectiveRole === "college"
      ? profile.collegeName || profile.name || "Institution Account"
      : effectiveRole === "admin"
      ? profile.name || "Administrator"
      : profile.name || "Student Profile";

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative">
        <DashboardHeader
          title="Account Settings"
          subtitle={effectiveRole ? roleConfig.headerSubtitle : null}
        />

        <main className="flex-1 p-4 sm:p-8 max-w-5xl mx-auto w-full">
          {!effectiveRole || loadingProfile ? (
            <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-xs flex items-center justify-center gap-3 text-sm font-semibold text-gray-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#4B9C93]" />
              <span>Loading account settings...</span>
            </div>
          ) : profileLoadError ? (
            <div
              role="alert"
              className="bg-white rounded-3xl p-6 sm:p-8 border border-red-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-red-700"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
                <div>
                  <p className="font-bold text-red-800">Unable to load profile settings</p>
                  <p className="text-xs sm:text-sm text-red-700 mt-1">{profileLoadError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadProfileFromServer()}
                className="shrink-0 px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* Role-Aware Settings Tabs Bar */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 border-b border-gray-200">
                {roleConfig.tabs.map(({ id, label }) => {
                  const Icon = TAB_ICONS[id] || User;
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveTab(id);
                        setFeedback(null);
                      }}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shrink-0 transition-all cursor-pointer ${
                        active
                          ? "bg-[#4B9C93] text-white shadow-xs"
                          : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Feedback Banner */}
              {feedback && (
                <div
                  className={`mb-6 p-4 rounded-2xl border flex items-center gap-2.5 text-xs sm:text-sm font-semibold shadow-xs ${
                    feedback.type === "error"
                      ? "bg-red-50 border-red-200 text-red-800"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800"
                  }`}
                >
                  {feedback.type === "error" ? (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Tab 1: Role-Specific Profile Info */}
              {activeTab === "profile" && (
                <form
                  noValidate
                  onSubmit={handleSaveProfile}
                  className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-xs space-y-6"
                >
                  {/* Shared Identity & Photo Uploader Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-6 border-b border-gray-100">
                    <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarUpload} className="hidden" aria-hidden="true" />

                    <div className="relative shrink-0">
                      <div
                        onClick={() => avatarInput.current?.click()}
                        aria-disabled={avatarUploading}
                        role="button"
                        tabIndex={0}
                        aria-label="Change profile photo"
                        title={avatarUploading ? "Uploading photo..." : "Click to change photo"}
                        onKeyDown={(e) => {
                          if ((e.key === "Enter" || e.key === " ") && !avatarUploading) {
                            e.preventDefault();
                            avatarInput.current?.click();
                          }
                        }}
                        className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center text-xl font-bold overflow-hidden border-2 border-gray-100 shadow-xs relative transition-all ${
                          avatarUploading
                            ? "cursor-wait opacity-80"
                            : "cursor-pointer hover:ring-2 hover:ring-[#4B9C93]/40"
                        }`}
                      >
                        {profile.profileIcon ? (
                          <img
                            src={profile.profileIcon}
                            alt={displayName}
                            className="w-full h-full object-cover"
                            onError={() => setProfile((prev) => ({ ...prev, profileIcon: "" }))}
                          />
                        ) : (
                          <div className="w-full h-full bg-[#4B9C93] text-white flex items-center justify-center">
                            {getInitials(displayName)}
                          </div>
                        )}

                        {avatarUploading && (
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-10">
                            <Loader2 className="w-5 h-5 text-white animate-spin" />
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => avatarInput.current?.click()}
                        disabled={avatarUploading}
                        className="absolute -bottom-1 -right-1 p-1.5 rounded-full bg-white border border-gray-200 shadow-2xs hover:bg-gray-50 text-gray-600 hover:text-gray-900 cursor-pointer disabled:cursor-not-allowed transition-all"
                        title="Change Photo"
                        aria-label="Change Photo"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-gray-900 text-base truncate">
                          {displayName}
                        </h3>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E6F7F3] text-[#3D867E]">
                          {effectiveRole === "admin" ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : effectiveRole === "company" ? (
                            <Building2 className="w-3 h-3" />
                          ) : (
                            <GraduationCap className="w-3 h-3" />
                          )}
                          {roleConfig.profileBadgeLabel}
                        </span>
                        {profile.profileIcon && (
                          <button
                            type="button"
                            onClick={handleRemoveAvatar}
                            disabled={avatarUploading}
                            className="text-[11px] text-red-500 hover:text-red-700 hover:underline flex items-center gap-1 cursor-pointer transition-colors"
                            title="Remove custom photo"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove photo</span>
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 truncate mt-0.5">
                        {effectiveRole === "student"
                          ? profile.college || "ShowMySkills Member"
                          : profile.email || roleConfig.profileBadgeLabel}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5 flex flex-wrap items-center gap-1">
                        <span>JPEG, PNG, WebP or SVG under 5MB</span>
                        {effectiveRole === "student" && (
                          <CompletionTag weight={15} completed={hasStudentPhoto} />
                        )}
                      </p>
                      {effectiveRole === "student" && !hasStudentPhoto && (
                        <p className="text-[11px] font-medium text-amber-700 mt-1">
                          Upload a clear human profile photo (+15%) to reach 100% profile completion.
                        </p>
                      )}

                      {avatarError && (
                        <p className="text-xs text-red-600 mt-1 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{avatarError}</span>
                        </p>
                      )}
                      {avatarSuccess && (
                        <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{avatarSuccess}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* ADMIN PROFILE FIELDS */}
                  {effectiveRole === "admin" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="admin-display-name"
                          className="block text-xs font-semibold text-gray-700 mb-1"
                        >
                          Display Name
                        </label>
                        <input
                          id="admin-display-name"
                          type="text"
                          required
                          value={profile.name}
                          onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="admin-email-readonly"
                          className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1"
                        >
                          <span>Email Address</span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md">
                            <Lock className="w-2.5 h-2.5" />
                            Read-only
                          </span>
                        </label>
                        <input
                          id="admin-email-readonly"
                          type="email"
                          value={profile.email}
                          readOnly
                          disabled
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs sm:text-sm text-gray-500 cursor-not-allowed"
                        />
                        <p className="text-[11px] text-gray-400 mt-1">
                          Administrator email is governed centrally and cannot be edited directly.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* COMPANY PROFILE FIELDS */}
                  {effectiveRole === "company" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Company Name
                          </label>
                          <input
                            type="text"
                            required
                            value={profile.companyName}
                            onChange={(e) =>
                              setProfile({ ...profile, companyName: e.target.value, name: e.target.value })
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Tagline
                          </label>
                          <input
                            type="text"
                            value={profile.tagline}
                            onChange={(e) => setProfile({ ...profile, tagline: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1">
                            <span>Work Email</span>
                            <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md">
                              Read-only
                            </span>
                          </label>
                          <input
                            type="email"
                            value={profile.email}
                            readOnly
                            disabled
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs sm:text-sm text-gray-500 cursor-not-allowed"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Contact Phone
                          </label>
                          <input
                            type="tel"
                            value={profile.phone}
                            onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Industry Type
                          </label>
                          <input
                            type="text"
                            value={profile.industryType}
                            onChange={(e) => setProfile({ ...profile, industryType: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Company Size
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 51–200"
                            value={profile.companySize}
                            onChange={(e) => setProfile({ ...profile, companySize: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Headquarters / Location
                          </label>
                          <input
                            type="text"
                            value={profile.location}
                            onChange={(e) => setProfile({ ...profile, location: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Website URL
                          </label>
                          <input
                            type="url"
                            value={profile.website}
                            onChange={(e) => setProfile({ ...profile, website: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Company LinkedIn URL
                        </label>
                        <input
                          type="url"
                          value={profile.companyLinkedin}
                          onChange={(e) =>
                            setProfile({ ...profile, companyLinkedin: e.target.value })
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          About Company
                        </label>
                        <textarea
                          rows={3}
                          value={profile.aboutCompany}
                          onChange={(e) => setProfile({ ...profile, aboutCompany: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                        />
                      </div>

                      <div className="pt-1">
                        <Link
                          href="/company/profile"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B9C93] hover:underline"
                        >
                          <span>Manage public company showcase</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </>
                  )}

                  {/* COLLEGE PROFILE FIELDS */}
                  {effectiveRole === "college" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Institution Name
                          </label>
                          <input
                            type="text"
                            required
                            value={profile.collegeName}
                            onChange={(e) =>
                              setProfile({ ...profile, collegeName: e.target.value, name: e.target.value })
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Placement Office / Role Title
                          </label>
                          <input
                            type="text"
                            value={profile.headline}
                            onChange={(e) => setProfile({ ...profile, headline: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1">
                            <span>Official Email</span>
                            <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md">
                              Read-only
                            </span>
                          </label>
                          <input
                            type="email"
                            value={profile.email}
                            readOnly
                            disabled
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs sm:text-sm text-gray-500 cursor-not-allowed"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Contact Phone
                          </label>
                          <input
                            type="tel"
                            value={profile.phone}
                            onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Institution Type
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Autonomous / University"
                            value={profile.collegeType}
                            onChange={(e) => setProfile({ ...profile, collegeType: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Campus Location
                          </label>
                          <input
                            type="text"
                            value={profile.location}
                            onChange={(e) => setProfile({ ...profile, location: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Official Website URL
                          </label>
                          <input
                            type="url"
                            value={profile.collegeWebsite}
                            onChange={(e) => setProfile({ ...profile, collegeWebsite: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Institution LinkedIn URL
                          </label>
                          <input
                            type="url"
                            value={profile.collegeLinkedin}
                            onChange={(e) => setProfile({ ...profile, collegeLinkedin: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          About Institution
                        </label>
                        <textarea
                          rows={3}
                          value={profile.aboutCollege}
                          onChange={(e) => setProfile({ ...profile, aboutCollege: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                        />
                      </div>

                      <div className="pt-1">
                        <Link
                          href="/college/profile"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B9C93] hover:underline"
                        >
                          <span>View institution showcase</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </>
                  )}

                  {/* STUDENT PROFILE FIELDS */}
                  {effectiveRole === "student" && (
                    <>
                      <div className={`rounded-xl border px-4 py-3.5 ${liveStudentCompletion >= 100 ? "border-emerald-200 bg-emerald-50/60" : "border-[#4B9C93]/25 bg-[#E6F7F3]/50"}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <span className="text-xs sm:text-sm font-bold text-gray-900">
                            Profile Completion: {liveStudentCompletion}%
                          </span>
                          <span className={`text-[11px] font-semibold ${liveStudentCompletion >= 100 ? "text-emerald-700" : "text-[#327069]"}`}>
                            {liveStudentCompletion >= 100
                              ? "100% Complete — Ready for applications & chat"
                              : `Complete all Required fields (${100 - liveStudentCompletion}% remaining)`}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/90 overflow-hidden border border-gray-200/70">
                          <div
                            className={`h-full transition-all duration-300 ${liveStudentCompletion >= 100 ? "bg-emerald-500" : "bg-[#4B9C93]"}`}
                            style={{ width: `${Math.min(100, Math.max(0, liveStudentCompletion))}%` }}
                          />
                        </div>
                        {liveMissingStudentFields.length > 0 && (
                          <p className="mt-2 text-[11px] text-gray-600">
                            <span className="font-semibold text-gray-800">Missing for 100%:</span>{" "}
                            {liveMissingStudentFields.map((f) => formatMissingFieldWithWeight(f)).join(", ")}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="settings-student-name" className="block text-xs font-semibold text-gray-700 mb-1">
                            Full Name
                            <CompletionTag weight={10} completed={Boolean(String(profile.name || "").trim())} />
                          </label>
                          <input
                            id="settings-student-name"
                            type="text"
                            required
                            maxLength={100}
                            value={profile.name}
                            onChange={(e) => setProfile((current) => ({ ...current, name: e.target.value }))}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-username" className="block text-xs font-semibold text-gray-700 mb-1">
                            Username (Portfolio URL)
                            <CompletionTag weight={5} completed={Boolean(String(profile.username || "").trim())} />
                          </label>
                          <div className="flex items-center rounded-xl border border-gray-200 focus-within:border-[#4B9C93] overflow-hidden bg-white">
                            <span className="pl-3.5 pr-1 text-xs sm:text-sm font-semibold text-gray-400 select-none">@</span>
                            <input
                              id="settings-student-username"
                              type="text"
                              maxLength={30}
                              placeholder="your-handle"
                              value={profile.username}
                              onChange={(e) =>
                                setProfile((current) => ({
                                  ...current,
                                  username: e.target.value.replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9._-]/g, ""),
                                }))
                              }
                              className="w-full pr-3.5 py-2.5 text-xs sm:text-sm text-gray-900 focus:outline-none bg-transparent"
                            />
                          </div>
                          <p className="text-[11px] text-gray-500 mt-1">
                            Portfolio link: showmyskills.xyphx.com/@{profile.username || "username"}
                          </p>
                        </div>
                        <div>
                          <label htmlFor="settings-student-headline" className="block text-xs font-semibold text-gray-700 mb-1">
                            Professional Headline
                            <CompletionTag weight={10} completed={Boolean(String(profile.headline || "").trim())} />
                          </label>
                          <input
                            id="settings-student-headline"
                            type="text"
                            maxLength={160}
                            value={profile.headline}
                            onChange={(e) => setProfile((current) => ({ ...current, headline: e.target.value }))}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-email" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1">
                            <span>Email Address</span>
                            <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md">
                              Read-only
                            </span>
                            <CompletionTag weight={5} completed={Boolean(String(profile.email || "").trim())} />
                          </label>
                          <input
                            id="settings-student-email"
                            type="email"
                            value={profile.email}
                            readOnly
                            disabled
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs sm:text-sm text-gray-500 cursor-not-allowed"
                          />
                        </div>
                        <div className="min-w-0">
                          <label htmlFor="settings-student-phone" className="block text-xs font-semibold text-gray-700 mb-1">
                            Phone Number
                            <CompletionTag weight={5} completed={hasStudentPhone} />
                          </label>
                          <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center gap-2">
                            <select
                              id="settings-student-country-code"
                              aria-label="Country calling code"
                              value={profile.phoneCountryCode}
                              onChange={(e) => {
                                setProfile((current) => ({ ...current, phoneCountryCode: e.target.value }));
                                if (studentPhoneError) setStudentPhoneError("");
                              }}
                              className={`w-full min-[420px]:w-[154px] min-[420px]:shrink-0 px-2.5 py-2.5 rounded-xl border bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93] ${studentPhoneError ? "border-red-400" : "border-gray-200"}`}
                            >
                              <option value="">Select country</option>
                              {PHONE_COUNTRY_CODES.map((item) => (
                                <option key={item.code} value={item.code}>
                                  {item.label}
                                </option>
                              ))}
                              {profile.phoneCountryCode &&
                                !PHONE_COUNTRY_CODES.some((item) => item.code === profile.phoneCountryCode) && (
                                  <option value={profile.phoneCountryCode}>{profile.phoneCountryCode}</option>
                                )}
                            </select>
                            <input
                              id="settings-student-phone"
                              type="tel"
                              inputMode="tel"
                              aria-label="Phone number"
                              maxLength={24}
                              placeholder="98765 43210"
                              value={profile.phoneNumber}
                              onChange={(e) => {
                                setProfile((current) => ({ ...current, phoneNumber: e.target.value }));
                                if (studentPhoneError) setStudentPhoneError("");
                              }}
                              className={`w-full min-w-0 min-[420px]:flex-1 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93] ${studentPhoneError ? "border-red-400 focus:border-red-500" : "border-gray-200"}`}
                            />
                          </div>
                          {studentPhoneError && (
                            <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
                              {studentPhoneError}
                            </p>
                          )}
                          <label className="mt-2 inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={privacy.showPhoneInPortfolio !== false}
                              onChange={async (e) => {
                                const nextPrivacy = { ...privacy, showPhoneInPortfolio: e.target.checked };
                                setPrivacy(nextPrivacy);
                                try {
                                  const res = await apiRequest("/auth/me", "PUT", { privacyPreferences: nextPrivacy });
                                  if (res?.data) syncCachedUser(res.data);
                                } catch (err) {
                                  showBanner(err?.message || "Failed to update portfolio visibility.", "error");
                                }
                              }}
                              className="rounded border-gray-300 text-[#4B9C93] focus:ring-[#4B9C93]"
                            />
                            <span>Show in portfolio</span>
                          </label>
                        </div>
                        <div>
                          <label htmlFor="settings-student-location" className="block text-xs font-semibold text-gray-700 mb-1">
                            Location
                            <CompletionTag weight={5} completed={Boolean(String(profile.location || "").trim())} />
                          </label>
                          <input
                            id="settings-student-location"
                            type="text"
                            maxLength={120}
                            value={profile.location}
                            onChange={(e) => setProfile((current) => ({ ...current, location: e.target.value }))}
                            placeholder="City, State or Country"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-college" className="block text-xs font-semibold text-gray-700 mb-1">
                            College / University
                            <CompletionTag weight={10} completed={Boolean(String(profile.college || "").trim())} />
                          </label>
                          <SelectWithOther
                            id="settings-student-college"
                            options={collegeOptions}
                            value={profile.college}
                            onChange={(val) => setProfile((current) => ({ ...current, college: val }))}
                            maxLength={160}
                            placeholder="Select your college / university"
                            otherLabel="+ Add College"
                            otherPlaceholder="Enter your college / university name"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-course" className="block text-xs font-semibold text-gray-700 mb-1">
                            Course
                            <CompletionTag weight={5} completed={Boolean(String(profile.course || "").trim())} />
                          </label>
                          <SelectWithOther
                            id="settings-student-course"
                            options={COURSE_OPTIONS}
                            value={profile.course}
                            onChange={(val) =>
                              setProfile((current) => ({ ...current, course: val }))
                            }
                            maxLength={120}
                            placeholder="Select your course"
                            otherPlaceholder="Enter your course (e.g., B.Tech, BCA, MCA)"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-branch" className="block text-xs font-semibold text-gray-700 mb-1">
                            Branch
                            <CompletionTag weight={5} completed={Boolean(String(profile.branch || "").trim())} />
                          </label>
                          <SelectWithOther
                            id="settings-student-branch"
                            options={getBranchesForCourse(profile.course)}
                            value={profile.branch}
                            onChange={(val) =>
                              setProfile((current) => ({ ...current, branch: val, department: val }))
                            }
                            maxLength={120}
                            placeholder="Select your department / branch"
                            otherPlaceholder="Enter your department / branch"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div className="min-w-0">
                          <label htmlFor="settings-student-grad-year" className="block text-xs font-semibold text-gray-700 mb-1">
                            Graduation Year
                            <CompletionTag weight={5} completed={Number(profile.gradYear) > 0} />
                          </label>
                          <SelectWithOther
                            id="settings-student-grad-year"
                            options={GRADUATION_YEARS}
                            value={profile.gradYear}
                            onChange={(val) => {
                              setProfile((current) => ({ ...current, gradYear: val }));
                              if (studentGradYearError) setStudentGradYearError("");
                            }}
                            inputType="number"
                            min="1900"
                            max="2200"
                            disabled={graduationYearVerified}
                            placeholder="Select graduation year"
                            otherPlaceholder="Enter graduation year (e.g. 2027)"
                            className={`w-full px-3.5 py-2.5 rounded-xl border bg-white text-xs sm:text-sm focus:outline-none focus:border-[#4B9C93] ${
                              graduationYearVerified
                                ? "border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed"
                                : studentGradYearError
                                ? "border-red-400 text-gray-900"
                                : "border-gray-200 text-gray-900"
                            }`}
                          />
                          {graduationYearVerified && (
                            <p className="mt-1 text-[11px] font-medium text-emerald-700">
                              Admin-verified graduation year is locked and cannot be edited.
                            </p>
                          )}
                          {studentGradYearError && (
                            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                              {studentGradYearError}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="settings-student-experience-level" className="block text-xs font-semibold text-gray-700 mb-1">
                            Experience Level
                            <CompletionTag weight={5} completed={Boolean(String(profile.experienceLevel || "").trim())} />
                          </label>
                          <select
                            id="settings-student-experience-level"
                            value={profile.experienceLevel}
                            onChange={(e) => setProfile((current) => ({ ...current, experienceLevel: e.target.value }))}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          >
                            <option value="">Select level</option>
                            {STUDENT_EXPERIENCE_LEVELS.map((level) => (
                              <option key={level} value={level}>
                                {level}
                              </option>
                            ))}
                            {profile.experienceLevel &&
                              !STUDENT_EXPERIENCE_LEVELS.includes(profile.experienceLevel) && (
                                <option value={profile.experienceLevel}>
                                  {profile.experienceLevel}
                                </option>
                              )}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="settings-student-open-to-work" className="block text-xs font-semibold text-gray-700 mb-1">
                            Open to Work Message
                            <CompletionTag />
                          </label>
                          <input
                            id="settings-student-open-to-work"
                            type="text"
                            maxLength={160}
                            value={profile.openToWorkMessage}
                            onChange={(e) => setProfile((current) => ({ ...current, openToWorkMessage: e.target.value }))}
                            placeholder="e.g., Open to summer full-stack internships"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-portfolio" className="block text-xs font-semibold text-gray-700 mb-1">
                            Portfolio URL
                            <CompletionTag />
                          </label>
                          <input
                            id="settings-student-portfolio"
                            type="url"
                            value={profile.portfolioUrl}
                            onChange={(e) => setProfile((current) => ({ ...current, portfolioUrl: e.target.value }))}
                            placeholder="https://"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label htmlFor="settings-student-github" className="block text-xs font-semibold text-gray-700 mb-1">
                            GitHub URL
                            <CompletionTag />
                          </label>
                          <input
                            id="settings-student-github"
                            type="url"
                            value={profile.github}
                            onChange={(e) => setProfile((current) => ({ ...current, github: e.target.value }))}
                            placeholder="https://github.com/"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="settings-student-linkedin" className="block text-xs font-semibold text-gray-700 mb-1">
                            LinkedIn URL
                            <CompletionTag />
                          </label>
                          <input
                            id="settings-student-linkedin"
                            type="url"
                            value={profile.linkedin}
                            onChange={(e) => setProfile((current) => ({ ...current, linkedin: e.target.value }))}
                            placeholder="https://linkedin.com/in/"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="settings-student-bio" className="block text-xs font-semibold text-gray-700 mb-1">
                          Bio &amp; Career Statement <span className="font-normal text-gray-400">(Optional)</span>
                        </label>
                        <textarea
                          id="settings-student-bio"
                          rows={3}
                          maxLength={3000}
                          value={profile.bio}
                          onChange={(e) => setProfile((current) => ({ ...current, bio: e.target.value }))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                        />
                      </div>

                      <div className="pt-4 border-t border-gray-100 space-y-3">
                        <div>
                          <h3 className="text-sm font-bold text-gray-900">
                            Resume
                            <CompletionTag weight={15} completed={hasStudentResume} />
                          </h3>
                          <p className="text-xs text-gray-500 mt-1">
                            Upload a PDF resume (.pdf) up to 5 MB.
                          </p>
                        </div>
                        <ResumeManager
                          resumeUrl={profile.resumeUrl}
                          onUploaded={(resumeUrl, resumeData) => {
                            setProfile((current) => ({ ...current, resumeUrl }));
                            syncCachedUser({
                              resumeUrl,
                              ...(resumeData?.completionPercentage !== undefined
                                ? { completionPercentage: resumeData.completionPercentage }
                                : {}),
                            });
                          }}
                        />
                        <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={privacy.showResumeInPortfolio !== false}
                            onChange={async (e) => {
                              const nextPrivacy = { ...privacy, showResumeInPortfolio: e.target.checked };
                              setPrivacy(nextPrivacy);
                              try {
                                const res = await apiRequest("/auth/me", "PUT", { privacyPreferences: nextPrivacy });
                                if (res?.data) syncCachedUser(res.data);
                              } catch (err) {
                                showBanner(err?.message || "Failed to update portfolio visibility.", "error");
                              }
                            }}
                            className="rounded border-gray-300 text-[#4B9C93] focus:ring-[#4B9C93]"
                          />
                          <span>Show in portfolio</span>
                        </label>
                      </div>

                      {/* Skills */}
                      <section className="pt-4 border-t border-gray-100 space-y-3">
                        <h3 className="text-sm font-bold text-gray-900">Skills <span className="font-normal text-gray-400">(Optional)</span></h3>
                        {(profile.skills || []).map((skill, index) => (
                          <div key={`settings-skill-${index}`} className="flex flex-col sm:flex-row gap-2 items-start">
                            <div className="w-full sm:flex-1">
                              <SelectWithOther
                                id={`settings-skill-${index}`}
                                options={POPULAR_SKILLS}
                                value={skill.name}
                                onChange={(val) => updateProfileRow("skills", index, "name", val)}
                                maxLength={80}
                                placeholder="Select skill"
                                otherPlaceholder="Enter custom skill name"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                              />
                            </div>
                            <div className="flex gap-2">
                              <select
                                aria-label={`Skill ${index + 1} level`}
                                value={skill.level || "intermediate"}
                                onChange={(e) => updateProfileRow("skills", index, "level", e.target.value)}
                                className="flex-1 sm:w-40 px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                              >
                                <option value="beginner">Beginner</option>
                                <option value="intermediate">Intermediate</option>
                                <option value="advanced">Advanced</option>
                                <option value="expert">Expert</option>
                              </select>
                              <button
                                type="button"
                                aria-label={`Remove skill ${index + 1}`}
                                onClick={() => removeProfileRow("skills", index)}
                                className="shrink-0 rounded-xl p-2.5 text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addProfileRow("skills", { name: "", level: "intermediate" })}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#3d867e] hover:bg-[#4B9C93]/10 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add skill
                        </button>
                      </section>

                      {/* Interests */}
                      <section className="pt-4 border-t border-gray-100 space-y-2.5">
                        <label
                          htmlFor="settings-student-interests"
                          className="block text-sm font-bold text-gray-900"
                        >
                          Interests <span className="font-normal text-gray-400">(Optional)</span>
                        </label>
                        {(() => {
                          const interestList = String(profile.interests || "")
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const addInterest = (item) => {
                            const clean = String(item || "").trim();
                            if (!clean) return;
                            if (interestList.some((x) => x.toLowerCase() === clean.toLowerCase())) return;
                            setProfile((current) => ({
                              ...current,
                              interests: [...interestList, clean].join(", "),
                            }));
                          };
                          const removeInterest = (item) => {
                            setProfile((current) => ({
                              ...current,
                              interests: interestList.filter((x) => x !== item).join(", "),
                            }));
                          };

                          return (
                            <>
                              {interestList.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {interestList.map((item) => (
                                    <span
                                      key={item}
                                      className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/25 px-3 py-1 text-xs font-semibold text-[#0D9488]"
                                    >
                                      {item}
                                      <button
                                        type="button"
                                        aria-label={`Remove ${item}`}
                                        onClick={() => removeInterest(item)}
                                        className="hover:text-red-600 cursor-pointer"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}

                              <select
                                id="settings-student-interests"
                                value={customInterestMode ? "__other__" : ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === "__other__") {
                                    setCustomInterestMode(true);
                                  } else if (val) {
                                    setCustomInterestMode(false);
                                    addInterest(val);
                                  }
                                }}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                              >
                                <option value="">Select an interest to add</option>
                                {POPULAR_INTERESTS.filter(
                                  (opt) => !interestList.some((x) => x.toLowerCase() === opt.toLowerCase())
                                ).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                                <option value="__other__">Other</option>
                              </select>

                              {customInterestMode && (
                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    value={customInterestInput}
                                    onChange={(e) => setCustomInterestInput(e.target.value)}
                                    placeholder="Enter custom interest"
                                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      addInterest(customInterestInput);
                                      setCustomInterestInput("");
                                      setCustomInterestMode(false);
                                    }}
                                    className="px-4 py-2 rounded-xl bg-[#4B9C93] text-white text-xs font-semibold hover:bg-[#3d867e] cursor-pointer"
                                  >
                                    Add
                                  </button>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </section>

                      {/* Projects */}
                      <section className="pt-4 border-t border-gray-100 space-y-3">
                        <h3 className="text-sm font-bold text-gray-900">Projects <CompletionTag /></h3>
                        {(profile.projects || []).map((project, index) => (
                          <div
                            key={`settings-project-${index}`}
                            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-gray-100 p-3.5 bg-gray-50/40"
                          >
                            <input
                              aria-label={`Project ${index + 1} title`}
                              value={project.title}
                              onChange={(e) => updateProfileRow("projects", index, "title", e.target.value)}
                              placeholder="Project title"
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <input
                              aria-label={`Project ${index + 1} tags`}
                              value={project.tags}
                              onChange={(e) => updateProfileRow("projects", index, "tags", e.target.value)}
                              placeholder="Tags, separated by commas"
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <textarea
                              aria-label={`Project ${index + 1} description`}
                              rows={2}
                              value={project.description}
                              onChange={(e) => updateProfileRow("projects", index, "description", e.target.value)}
                              placeholder="Description"
                              className="w-full sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <input
                              aria-label={`Project ${index + 1} repository URL`}
                              type="url"
                              value={project.repoUrl}
                              onChange={(e) => updateProfileRow("projects", index, "repoUrl", e.target.value)}
                              placeholder="Repository URL"
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <div className="flex gap-2">
                              <input
                                aria-label={`Project ${index + 1} live URL`}
                                type="url"
                                value={project.liveUrl}
                                onChange={(e) => updateProfileRow("projects", index, "liveUrl", e.target.value)}
                                placeholder="Live URL"
                                className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                              />
                              <button
                                type="button"
                                aria-label={`Remove project ${index + 1}`}
                                onClick={() => removeProfileRow("projects", index)}
                                className="shrink-0 rounded-xl p-2.5 text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            addProfileRow("projects", {
                              id: "",
                              title: "",
                              description: "",
                              tags: "",
                              verified: false,
                              repoUrl: "",
                              liveUrl: "",
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#3d867e] hover:bg-[#4B9C93]/10 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add project
                        </button>
                      </section>

                      {/* Certifications */}
                      <section className="pt-4 border-t border-gray-100 space-y-3">
                        <h3 className="text-sm font-bold text-gray-900">Certifications <CompletionTag /></h3>
                        {(profile.certifications || []).map((item, index) => (
                          <div key={`settings-cert-${index}`} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              aria-label={`Certification ${index + 1} name`}
                              value={item.name}
                              onChange={(e) => updateProfileRow("certifications", index, "name", e.target.value)}
                              placeholder="Certification"
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <input
                              aria-label={`Certification ${index + 1} organization`}
                              value={item.issuingOrganization}
                              onChange={(e) =>
                                updateProfileRow("certifications", index, "issuingOrganization", e.target.value)
                              }
                              placeholder="Issuing organization"
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <div className="flex gap-2">
                              <input
                                aria-label={`Certification ${index + 1} date`}
                                type="date"
                                value={item.validationDate}
                                onChange={(e) =>
                                  updateProfileRow("certifications", index, "validationDate", e.target.value)
                                }
                                className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                              />
                              <button
                                type="button"
                                aria-label={`Remove certification ${index + 1}`}
                                onClick={() => removeProfileRow("certifications", index)}
                                className="shrink-0 rounded-xl p-2.5 text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            addProfileRow("certifications", {
                              name: "",
                              issuingOrganization: "",
                              validationDate: "",
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#3d867e] hover:bg-[#4B9C93]/10 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add certification
                        </button>
                      </section>

                      {/* Achievements */}
                      <section className="pt-4 border-t border-gray-100 space-y-3">
                        <h3 className="text-sm font-bold text-gray-900">Achievements <CompletionTag /></h3>
                        {(profile.achievements || []).map((item, index) => (
                          <div key={`settings-achievement-${index}`} className="flex flex-col sm:flex-row gap-2">
                            <input
                              aria-label={`Achievement ${index + 1}`}
                              value={item.achievement}
                              onChange={(e) =>
                                updateProfileRow("achievements", index, "achievement", e.target.value)
                              }
                              placeholder="Achievement"
                              className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                            <div className="flex gap-2">
                              <input
                                aria-label={`Achievement ${index + 1} year`}
                                type="number"
                                min="1900"
                                max="2200"
                                value={item.year}
                                onChange={(e) => updateProfileRow("achievements", index, "year", e.target.value)}
                                placeholder="Year"
                                className="flex-1 sm:w-32 px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                              />
                              <button
                                type="button"
                                aria-label={`Remove achievement ${index + 1}`}
                                onClick={() => removeProfileRow("achievements", index)}
                                className="shrink-0 rounded-xl p-2.5 text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addProfileRow("achievements", { achievement: "", year: "" })}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#3d867e] hover:bg-[#4B9C93]/10 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add achievement
                        </button>
                      </section>

                      {(() => {
                        const statusMeta = getVerificationStatusMeta(verificationStatus);
                        const canSubmitVerification = canStudentSubmitVerification(
                          verificationStatus,
                          latestVerificationReq
                        );
                        const statusToneMap = {
                          emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
                          amber: "bg-amber-50 text-amber-800 border-amber-200",
                          orange: "bg-orange-50 text-orange-800 border-orange-200",
                          rose: "bg-rose-50 text-rose-700 border-rose-200",
                          slate: "bg-slate-100 text-slate-700 border-slate-200",
                        };
                        const pillClasses =
                          statusToneMap[statusMeta.tone] || statusToneMap.slate;

                        return (
                          <div
                            data-testid="settings-student-verification"
                            className="pt-4 border-t border-gray-100 space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <ShieldCheck className="w-4 h-4 text-[#4B9C93]" />
                                  <h3 className="text-sm font-bold text-gray-900">
                                    Verify Student Profile
                                  </h3>
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${pillClasses}`}
                                  >
                                    {verificationStatus === "pending" && (
                                      <Clock className="w-3 h-3" />
                                    )}
                                    {verificationStatus === "approved" && (
                                      <CheckCircle2 className="w-3 h-3" />
                                    )}
                                    {statusMeta.label}
                                  </span>
                                </div>
                                <p className="text-xs text-gray-500 mt-1">
                                  {statusMeta.description}
                                </p>
                              </div>
                              <Link
                                href="/verification"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
                              >
                                <span>Open Verification Centre</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Link>
                            </div>

                            {latestVerificationReq?.latestAdminMessage?.message && (
                              <p
                                className={`text-xs rounded-lg px-3 py-2 border ${
                                  verificationStatus === "rejected"
                                    ? "text-rose-800 bg-rose-50 border-rose-200"
                                    : "text-[#0F4C45] bg-[#E6F7F3] border-[#4B9C93]/35"
                                }`}
                              >
                                <strong>Message from the verification team:</strong>{" "}
                                {latestVerificationReq.latestAdminMessage.message}
                              </p>
                            )}

                            {canSubmitVerification && (
                              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 space-y-3">
                                <input
                                  ref={idCameraInputRef}
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  capture="environment"
                                  onChange={handleSelectVerificationFile}
                                  className="hidden"
                                  aria-label="Capture student ID card photo with camera"
                                />
                                <input
                                  ref={idFileUploadInputRef}
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,application/pdf"
                                  onChange={handleSelectVerificationFile}
                                  className="hidden"
                                  aria-label="Upload student ID card image or PDF"
                                />

                                <div className="flex flex-wrap items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => idCameraInputRef.current?.click()}
                                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-800 hover:bg-gray-100 cursor-pointer"
                                  >
                                    <Camera className="w-3.5 h-3.5 text-[#4B9C93]" />
                                    <span>Take ID Photo (Camera)</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => idFileUploadInputRef.current?.click()}
                                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-800 hover:bg-gray-100 cursor-pointer"
                                  >
                                    <Upload className="w-3.5 h-3.5 text-[#4B9C93]" />
                                    <span>Upload ID File</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={handleSubmitStudentVerification}
                                    disabled={
                                      submittingVerification ||
                                      (!idCardFile &&
                                        !latestVerificationReq?.hasDocument &&
                                        !hasExistingCollegeIdDoc)
                                    }
                                    className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                                  >
                                    {submittingVerification ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {submittingVerification
                                        ? "Submitting..."
                                        : verificationStatus === "rejected"
                                          ? "Resubmit ID"
                                          : "Submit Verification"}
                                    </span>
                                  </button>
                                </div>

                                <p className="text-[11px] text-gray-500">
                                  {idCardFile
                                    ? `Selected: ${idCardFile.name}`
                                    : hasExistingCollegeIdDoc || latestVerificationReq?.hasDocument
                                      ? "An ID card scan is already attached to your account, or you can attach a new photo/PDF (JPG, PNG, WebP, or PDF up to 5 MB)."
                                      : "Accepted formats: JPG, PNG, WebP, or PDF up to 5 MB."}
                                </p>

                                {idVerificationError && (
                                  <p className="text-xs font-medium text-rose-700 flex items-center gap-1.5">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{idVerificationError}</span>
                                  </p>
                                )}

                                {idVerificationSuccess && (
                                  <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>{idVerificationSuccess}</span>
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  )}

                  {feedback && (
                    <div
                      role="status"
                      className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
                        feedback.type === "error"
                          ? "bg-red-50 border-red-200 text-red-700"
                          : "bg-emerald-50 border-emerald-200 text-emerald-700"
                      }`}
                    >
                      {feedback.type === "error" ? (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      )}
                      <span>{feedback.text}</span>
                    </div>
                  )}

                  <div className="pt-4 border-t border-gray-100 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-2.5 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center gap-2 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{saving ? "Saving..." : "Save Profile"}</span>
                    </button>
                  </div>
                </form>
              )}

              {avatarEditorFile && (
                <ProfileImageEditor
                  file={avatarEditorFile}
                  onCancel={() => setAvatarEditorFile(null)}
                  onApply={handleAvatarApply}
                />
              )}

              {/* Tab 2: Account & Security (Role-Aware Copy + Password + 2FA + Active Sessions) */}
              {activeTab === "security" && (
                <form
                  onSubmit={handleSaveSecurity}
                  className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-xs space-y-6"
                >
                  <div>
                    <h3 className="font-bold text-gray-900 text-base mb-1">Password Management</h3>
                    <p className="text-xs text-gray-500 mb-4">{roleConfig.securitySubtitle}</p>
                    <div className="space-y-3 max-w-md">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Current Password
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type={showCurrentPassword ? "text" : "password"}
                            placeholder="••••••••"
                            value={passwords.current}
                            onChange={(e) =>
                              setPasswords({ ...passwords, current: e.target.value })
                            }
                            className="w-full px-3.5 pr-10 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm focus:outline-none focus:border-[#4B9C93]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                            aria-label={showCurrentPassword ? "Hide password" : "Show password"}
                            title={showCurrentPassword ? "Hide password" : "Show password"}
                            className="absolute right-3 p-1 rounded-md text-gray-400 hover:text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#4B9C93] transition-colors cursor-pointer"
                          >
                            {showCurrentPassword ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          New Password
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type={showNewPassword ? "text" : "password"}
                            placeholder="••••••••"
                            value={passwords.newPass}
                            onChange={(e) =>
                              setPasswords({ ...passwords, newPass: e.target.value })
                            }
                            className="w-full px-3.5 pr-10 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm focus:outline-none focus:border-[#4B9C93]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                            aria-label={showNewPassword ? "Hide password" : "Show password"}
                            title={showNewPassword ? "Hide password" : "Show password"}
                            className="absolute right-3 p-1 rounded-md text-gray-400 hover:text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#4B9C93] transition-colors cursor-pointer"
                          >
                            {showNewPassword ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Confirm New Password
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type={showConfirmPassword ? "text" : "password"}
                            placeholder="••••••••"
                            value={passwords.confirmPass}
                            onChange={(e) =>
                              setPasswords({ ...passwords, confirmPass: e.target.value })
                            }
                            className="w-full px-3.5 pr-10 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm focus:outline-none focus:border-[#4B9C93]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                            title={showConfirmPassword ? "Hide password" : "Show password"}
                            className="absolute right-3 p-1 rounded-md text-gray-400 hover:text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#4B9C93] transition-colors cursor-pointer"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Two-Factor Authentication */}
                  <div className="pt-6 border-t border-gray-100">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h4 className="font-bold text-sm text-gray-900">
                          Two-Factor Authentication (2FA)
                        </h4>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Require an authentication code when signing in
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-pressed={twoFactor}
                        aria-label="Toggle Two-Factor Authentication"
                        disabled={factorBusy || Boolean(factorChallenge)}
                        onClick={handleTwoFactor}
                        className={`w-12 h-6 rounded-full transition-colors cursor-pointer relative p-0.5 shrink-0 ${
                          twoFactor ? "bg-[#4B9C93]" : "bg-gray-300"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${
                            twoFactor ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Active Sessions Management */}
                  {factorChallenge && (
                    <div className="space-y-2">
                      <label htmlFor="settings-two-factor" className="block text-xs font-semibold">
                        Enter the six-digit code sent to your verified email
                      </label>
                      <input id="settings-two-factor" value={factorCode} maxLength={6} inputMode="numeric" autoComplete="one-time-code"
                        onChange={(event) => setFactorCode(event.target.value)}
                        className="rounded-xl border border-gray-200 px-3 py-2 text-sm" />
                      <button type="button" onClick={handleTwoFactor} disabled={factorBusy || !/^[0-9]{6}$/.test(factorCode)}
                        className="ml-2 text-xs font-semibold text-teal-700 disabled:opacity-50">Confirm</button>
                      <button type="button" disabled={factorBusy} onClick={() => { setFactorChallenge(null); setFactorCode(""); }}
                        className="ml-2 text-xs text-gray-600">Cancel</button>
                    </div>
                  )}
                  <div className="pt-6 border-t border-gray-100">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#E6F7F3] text-[#4B9C93] flex items-center justify-center shrink-0">
                          <MonitorSmartphone className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-gray-900">Active Sessions</h4>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {activeSessionCount !== null
                              ? `${activeSessionCount} active refresh ${
                                  activeSessionCount === 1 ? "session" : "sessions"
                                } on your account.`
                              : "Manage signed-in sessions across devices."}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleRevokeOtherSessions}
                          disabled={revokingSessions}
                          className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {revokingSessions ? "Revoking..." : "Sign Out Other Sessions"}
                        </button>
                        <button
                          type="button"
                          onClick={handleSignOutThisDevice}
                          className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign Out This Device</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {feedback && (
                    <div
                      role="status"
                      className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
                        feedback.type === "error"
                          ? "bg-red-50 border-red-200 text-red-700"
                          : "bg-emerald-50 border-emerald-200 text-emerald-700"
                      }`}
                    >
                      {feedback.type === "error" ? (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      )}
                      <span>{feedback.text}</span>
                    </div>
                  )}

                  <div className="pt-4 border-t border-gray-100 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-2.5 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center gap-2 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{saving ? "Saving..." : "Save Security Settings"}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Tab 3: Role-Scoped Notifications */}
              {activeTab === "notifications" && (
                <form
                  onSubmit={handleSaveNotifications}
                  className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-xs space-y-5"
                >
                  <h3 className="font-bold text-gray-900 text-base mb-2">
                    Notification Preferences
                  </h3>

                  {roleConfig.notificationOptions.map(({ key, title, desc }) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-4 py-3 border-b border-gray-50"
                    >
                      <div>
                        <div className="font-bold text-xs sm:text-sm text-gray-800">{title}</div>
                        <div className="text-xs text-gray-500">{desc}</div>
                      </div>
                      <button
                        type="button"
                        aria-pressed={Boolean(notifs[key])}
                        aria-label={`Toggle ${title}`}
                        onClick={() => setNotifs({ ...notifs, [key]: !notifs[key] })}
                        className={`w-12 h-6 rounded-full transition-colors cursor-pointer relative p-0.5 shrink-0 ${
                          notifs[key] ? "bg-[#4B9C93]" : "bg-gray-300"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${
                            notifs[key] ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  ))}

                  <div className="pt-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-2.5 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center gap-2 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{saving ? "Saving..." : "Save Preferences"}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Tab 4: Privacy (Student Only) */}
              {activeTab === "privacy" && effectiveRole === "student" && (
                <form
                  onSubmit={handleSavePrivacy}
                  className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-xs space-y-5"
                >
                  <h3 className="font-bold text-gray-900 text-base mb-2">Privacy & Visibility</h3>

                  {[
                    {
                      key: "publicProfile",
                      title: "Public Talent Profile",
                      desc: "Allow partner companies and peer developers to find your portfolio via search.",
                    },
                    {
                      key: "showScoresToRecruiters",
                      title: "Display Verified Skill Scores",
                      desc: "Show percentage scores and test results directly on your applications.",
                    },
                    {
                      key: "allowDirectMessages",
                      title: "Allow Recruiter Inquiries",
                      desc: "Permit approved tech companies to send interview requests directly.",
                    },
                  ].map(({ key, title, desc }) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-4 py-3 border-b border-gray-50"
                    >
                      <div>
                        <div className="font-bold text-xs sm:text-sm text-gray-800">{title}</div>
                        <div className="text-xs text-gray-500">{desc}</div>
                      </div>
                      <button
                        type="button"
                        aria-pressed={Boolean(privacy[key])}
                        aria-label={`Toggle ${title}`}
                        onClick={() => setPrivacy({ ...privacy, [key]: !privacy[key] })}
                        className={`w-12 h-6 rounded-full transition-colors cursor-pointer relative p-0.5 shrink-0 ${
                          privacy[key] ? "bg-[#4B9C93]" : "bg-gray-300"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${
                            privacy[key] ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  ))}

                  <div className="pt-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-2.5 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center gap-2 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{saving ? "Saving..." : "Save Privacy"}</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
