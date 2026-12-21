"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Users,
  Search,
  SlidersHorizontal,
  CheckCircle2,
  X,
  GraduationCap,
  Building2,
  Shield,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Phone,
  RefreshCw,
  Calendar,
  Trash2,
  Eye,
  Pencil,
  Save,
  Loader2,
  Mail,
  MapPin,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import StudentRoleTag, { resolveStudentRoleTag } from "@/components/StudentRoleTag";
import { adminService, apiFetch } from "@/services/apiClient";
import { useDialog } from "@/context/DialogContext";
import { formatStarCount } from "@/utils/formatStarCount.mjs";
import { getMissingStudentProfileFields, formatMissingFieldWithWeight } from "@/features/profile/profileUtils.mjs";


const ROLE_TABS = [
  { key: "all", label: "All Users", icon: Users },
  { key: "student", label: "Students", icon: GraduationCap },
  { key: "company", label: "Companies", icon: Building2 },
  { key: "ambassador", label: "Ambassadors", icon: GraduationCap },
  { key: "multiple", label: "Multiple roles", icon: Users },
  { key: "admin", label: "Admins", icon: Shield },
];

const ROLE_BADGES = {
  student: "bg-[#E6F7F3] text-[#0F5A51] border-[#4B9C93]/40",
  company: "bg-blue-50 text-blue-700 border-blue-200",
  college: "bg-amber-50 text-amber-800 border-amber-200",
  admin: "bg-purple-50 text-purple-700 border-purple-200",
};

// Supported student community tags: Student (default, hidden in UI), Contributor, Promoter, Ambassador, Maintainer, Admin
const STUDENT_TAG_OPTIONS = [
  { value: "all", label: "All" },
  { value: "Student", label: "Students (Default)" },
  { value: "Contributor", label: "Contributors" },
  { value: "Promoter", label: "Promoters" },
  { value: "Ambassador", label: "Ambassadors" },
  { value: "Maintainer", label: "Maintainers" },
  { value: "Admin", label: "Admins" },
];

// Reference pass-out years for student filtering
const GRADUATION_YEAR_OPTIONS = [
  { value: "all", label: "All Pass-Out Years" },
  { value: "2028", label: "2028" },
  { value: "2027", label: "2027" },
  { value: "2026", label: "2026" },
  { value: "2025", label: "2025" },
  { value: "2024", label: "2024" },
  { value: "missing", label: "Not Specified" },
];

function AdminUsersContent() {
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("role")?.toLowerCase();
  const initialRole = ["student", "company", "admin", "ambassador", "multiple"].includes(roleParam) ? roleParam : "all";

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeRole, setActiveRole] = useState(initialRole); // "all" | "student" | "company" | "admin"

  // Sync active tab if query parameters change (e.g. from dashboard links or back/forward)
  useEffect(() => {
    const currentParam = searchParams.get("role")?.toLowerCase();
    if (currentParam && ["student", "company", "admin", "ambassador", "multiple"].includes(currentParam)) {
      setActiveRole(currentParam);
      setPage(1);
    } else if (!currentParam || currentParam === "all") {
      setActiveRole("all");
    }
  }, [searchParams]);
  const [selectedTagFilter, setSelectedTagFilter] = useState("all"); // "all" | "Student" | "Contributor" | "Promoter" | "Ambassador" | "Maintainer" | "Admin"
  const [selectedYearFilter, setSelectedYearFilter] = useState("all"); // "all" | "2026" | "missing" etc.
  const [statusFilter, setStatusFilter] = useState("all"); // "all" | "verified" | "unverified"
  const [searchQuery, setSearchQuery] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [updatingTag, setUpdatingTag] = useState(null);
  const [showCollegesModal, setShowCollegesModal] = useState(false);
  const [collegesList, setCollegesList] = useState([]);
  const [loadingColleges, setLoadingColleges] = useState(false);
  const [removingCollege, setRemovingCollege] = useState("");
  const [editingCollegeName, setEditingCollegeName] = useState("");
  const [editingCollegeDraft, setEditingCollegeDraft] = useState("");
  const [savingCollege, setSavingCollege] = useState("");
  const [mergeTargets, setMergeTargets] = useState({});
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [detailModalUser, setDetailModalUser] = useState(null);
  const [detailModalMode, setDetailModalMode] = useState("view"); // "view" | "edit"
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingDetail, setSavingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailForm, setDetailForm] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit,
      };

      if (activeRole !== "all") {
        params.role = activeRole;
      }
      // Tag & graduation year filters are only relevant in the Students tab
      if (activeRole === "student") {
        if (selectedTagFilter !== "all") {
          params.roleTag = selectedTagFilter;
        }
        if (selectedYearFilter !== "all") {
          params.graduationYear = selectedYearFilter;
        }
      }
      if (statusFilter !== "all") {
        params.status = statusFilter;
      }
      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }

      const res = await adminService.getUserDirectory(params);
      if (res && Array.isArray(res.users)) {
        const mapped = res.users.map((u, i) => {
          const role = (u.role || "student").toLowerCase();
          const isStudent = role === "student";
          const isCompany = role === "company";
          const isCollege = role === "college";
          const isAdmin = role === "admin";

          const isVerified = Boolean(
            u.emailVerified ||
            u.collegeIdVerified ||
            u.companyProfile?.isVerified
          );

          // Default Student tag is hidden in UI; special tags display as badges.
          const displayTag = resolveStudentRoleTag(u.roleTag);

          return {
            id: u._id || u.id || `user-${i + 1}`,
            name: u.name || "Unnamed User",
            email: u.email || "",
            phone: u.phone || "",
            role, roles:u.roles, applications:u.applications, accountStatus:u.accountStatus,
            isStudent,
            isCompany,
            isCollege,
            isAdmin,
            roleTag: displayTag,
            headline: u.headline || "",
            location: u.location || "",
            twoFactorEnabled: Boolean(u.twoFactorEnabled),
            emailVerified: Boolean(u.emailVerified),
            isVerified,
            avatar:
              u.profileIcon ||
              u.companyProfile?.logo ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                (isCompany && u.companyProfile?.companyName) || u.name || "User"
              )}&background=${
                isStudent ? "4B9C93" : isCompany ? "2563EB" : isCollege ? "D97706" : "7C3AED"
              }&color=fff&size=180`,
            starCount: Number(u.starCount ?? 0),
            joined: u.createdAt
              ? new Date(u.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  year: "numeric",
                })
              : "Recently",

            // Student specific fields
            college: u.college || "",
            course: u.course || "",
            branch: u.branch || "",
            graduationYear: u.graduationYear || null,
            collegeIdVerified: Boolean(u.collegeIdVerified),

            // Company specific fields
            companyName: u.companyProfile?.companyName || "",
            industry: u.companyProfile?.industryType || "",
            companySize: u.companyProfile?.companySize || "",
            website: u.companyProfile?.website || u.collegeProfile?.website || "",
            companyVerified: Boolean(u.companyProfile?.isVerified),

            // College specific fields (visible when viewing All Users)
            collegeProfileName: u.collegeProfile?.collegeName || "",
            collegeType: u.collegeProfile?.collegeType || "",
            pincode: u.collegeProfile?.pincode || "",
            placementRate: u.collegeProfile?.placementRate || null,
          };
        });
        setUsers(mapped);
        if (res.pagination) {
          setPagination(res.pagination);
        }
      }
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [activeRole, selectedTagFilter, selectedYearFilter, statusFilter, searchQuery, page, limit]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Handle student community tag change.
  // The account role is never touched; a failed request restores the previous tag.
  const handleTagChange = async (studentId, newTag) => {
    const target = users.find((s) => s.id === studentId);
    const previousTag = target?.roleTag;
    if (!target || !previousTag || previousTag === newTag) return;

    setUpdatingTag(studentId);
    setUsers((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, roleTag: newTag } : s))
    );

    try {
      const response = await adminService.updateRoleTag(studentId, newTag);
      const confirmedTag = response?.data?.roleTag || newTag;
      setUsers((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, roleTag: confirmedTag } : s))
      );
      setToastMessage(`Assigned '${confirmedTag}' to ${target.name}`);
      // A filtered view may no longer contain this student after the update.
      await fetchUsers();
    } catch {
      setUsers((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, roleTag: previousTag } : s))
      );
      setToastMessage("Failed to update student tag");
    } finally {
      setUpdatingTag(null);
      setTimeout(() => setToastMessage(""), 4000);
    }
  };

  // Reset filters
  const handleResetFilters = () => {
    setActiveRole("all");
    setSelectedTagFilter("all");
    setSelectedYearFilter("all");
    setStatusFilter("all");
    setSearchQuery("");
    setPage(1);
  };

  const mapDetailToForm = (u) => ({
    name: u.name || "",
    username: u.username || "",
    email: u.email || "",
    phone: u.phone || "",
    headline: u.headline || "",
    bio: u.bio || "",
    location: u.location || "",
    experienceLevel: u.experienceLevel || "",
    college: u.college || "",
    course: u.course || "",
    branch: u.branch || "",
    graduationYear: u.graduationYear ? String(u.graduationYear) : "",
    interests: Array.isArray(u.interests) ? u.interests.join(", ") : "",
    portfolioUrl: u.portfolioUrl || "",
    githubUrl: u.githubUrl || "",
    linkedinUrl: u.linkedinUrl || "",
    openToWorkMessage: u.openToWorkMessage || "",
    emailVerified: Boolean(u.emailVerified),
    collegeIdVerified: Boolean(u.collegeIdVerified),
    graduationYearVerified: Boolean(u.graduationYearVerified),
    profilePhotoFaceVerified: Boolean(u.profilePhotoFaceVerified),
    companyName: u.companyProfile?.companyName || "",
    companyTagline: u.companyProfile?.tagline || "",
    companyIndustry: u.companyProfile?.industryType || "",
    companySize: u.companyProfile?.companySize || "",
    companyLocation: u.companyProfile?.location || "",
    companyWebsite: u.companyProfile?.website || "",
    companyLinkedin: u.companyProfile?.linkedin || "",
    companyAbout: u.companyProfile?.aboutCompany || "",
    companyVerified: Boolean(u.companyProfile?.isVerified),
    collegeProfileName: u.collegeProfile?.collegeName || "",
    collegeType: u.collegeProfile?.collegeType || "",
    collegeWebsite: u.collegeProfile?.website || "",
    collegeLinkedin: u.collegeProfile?.linkedin || "",
    collegePincode: u.collegeProfile?.pincode || "",
    collegeAbout: u.collegeProfile?.aboutCollege || "",
  });

  const openUserDetailModal = async (userId, mode = "view") => {
    setDetailModalMode(mode);
    setDetailError("");
    setLoadingDetail(true);
    setDetailModalUser({ _id: userId });
    try {
      const res = await adminService.getUserById(userId);
      if (res?.data) {
        setDetailModalUser(res.data);
        setDetailForm(mapDetailToForm(res.data));
      } else {
        setDetailError("Unable to load user details.");
      }
    } catch (err) {
      setDetailError(err?.message || "Failed to load user details.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSaveUserDetail = async (e) => {
    e.preventDefault();
    if (!detailModalUser?._id || !detailForm) return;
    setSavingDetail(true);
    setDetailError("");
    try {
      const userRole = String(detailModalUser.role || "student").toLowerCase();
      const payload = {
        name: detailForm.name,
        username: detailForm.username,
        email: detailForm.email,
        phone: detailForm.phone,
        headline: detailForm.headline,
        bio: detailForm.bio,
        location: detailForm.location,
        experienceLevel: detailForm.experienceLevel,
        college: detailForm.college,
        course: detailForm.course,
        branch: detailForm.branch,
        graduationYear: detailForm.graduationYear ? Number(detailForm.graduationYear) : null,
        interests: detailForm.interests,
        portfolioUrl: detailForm.portfolioUrl,
        githubUrl: detailForm.githubUrl,
        linkedinUrl: detailForm.linkedinUrl,
        openToWorkMessage: detailForm.openToWorkMessage,
        emailVerified: detailForm.emailVerified,
        collegeIdVerified: detailForm.collegeIdVerified,
        graduationYearVerified: detailForm.graduationYearVerified,
        profilePhotoFaceVerified: detailForm.profilePhotoFaceVerified,
      };
      if (userRole === "company") {
        payload.companyProfile = {
          companyName: detailForm.companyName,
          tagline: detailForm.companyTagline,
          industryType: detailForm.companyIndustry,
          companySize: detailForm.companySize,
          location: detailForm.companyLocation,
          website: detailForm.companyWebsite,
          linkedin: detailForm.companyLinkedin,
          aboutCompany: detailForm.companyAbout,
          isVerified: detailForm.companyVerified,
        };
      }
      if (userRole === "college") {
        payload.collegeProfile = {
          collegeName: detailForm.collegeProfileName,
          collegeType: detailForm.collegeType,
          website: detailForm.collegeWebsite,
          linkedin: detailForm.collegeLinkedin,
          pincode: detailForm.collegePincode,
          aboutCollege: detailForm.collegeAbout,
        };
      }
      const res = await adminService.updateUser(detailModalUser._id, payload);
      if (res?.data) {
        setDetailModalUser(res.data);
        setDetailForm(mapDetailToForm(res.data));
      }
      setDetailModalMode("view");
      setToastMessage(res?.message || "User details updated successfully.");
      setTimeout(() => setToastMessage(""), 4000);
      await fetchUsers();
    } catch (err) {
      setDetailError(err?.message || "Failed to update user details.");
    } finally {
      setSavingDetail(false);
    }
  };

  async function manage(user, action, value) {
    const reason = action === 'grant'
      ? undefined
      : await dialog.prompt({
          title: 'Reason Required',
          message: `Provide a reason to ${action} ${value} for ${user.email}.`,
          placeholder: 'Reason (10 to 1000 characters)',
          minLength: 10,
          maxLength: 1000,
          tone: 'danger',
        });
    if (reason === null) return;
    const confirmed = await dialog.confirm({
      title: 'Confirm Access Change',
      message: `${action[0].toUpperCase()}${action.slice(1)} ${value} for ${user.email}?`,
      confirmLabel: action === 'grant' ? 'Grant Access' : 'Confirm',
      tone: action === 'grant' ? 'brand' : 'danger',
    });
    if (!confirmed) return;
    const status = action === 'set status';
    try {
      await apiFetch('/admin/users/' + user.id + (status ? '/status' : '/roles/' + action),
        'POST',{ confirmed:true, reason, [status ? 'status' : 'role']:value });
      await fetchUsers();
    } catch (e) { await dialog.alert({ title: 'Action Failed', message: e.message, tone: 'danger' }); }
  }

  const isStudentTab = activeRole === "student";

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative pb-12 min-w-0 overflow-x-hidden">
        {/* Header with subtitle removed as requested */}
        <DashboardHeader
          title="Users & Handles"
          subtitle=""
        />

        <main className="flex-1 p-4 sm:p-8 max-w-7xl mx-auto w-full">
          {/* Toast Notification */}
          {toastMessage && (
            <div className="mb-4 p-3 rounded-2xl bg-emerald-500 text-white text-xs font-bold shadow-md flex items-center justify-between animate-in fade-in">
              <span>✓ {toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage("")}
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Account Role Tabs Bar: All Users, Students, Companies, Admins */}
          <div className="bg-white rounded-2xl p-2 mb-6 border border-gray-100 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
              {ROLE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeRole === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setActiveRole(tab.key);
                      // Reset student-only filters when leaving Students tab
                      if (tab.key !== "student") {
                        setSelectedTagFilter("all");
                        setSelectedYearFilter("all");
                      }
                      setPage(1);
                    }}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? "bg-[#181E29] text-white shadow-xs"
                        : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? "text-[#4B9C93]" : "text-gray-400"}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={async () => {
                  setShowCollegesModal(true);
                  setLoadingColleges(true);
                  try {
                    const res = await adminService.getColleges();
                    setCollegesList(Array.isArray(res?.data) ? res.data : []);
                  } catch {
                    setCollegesList([]);
                  } finally {
                    setLoadingColleges(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0D9488] bg-[#E6F7F3] hover:bg-[#d2f2ea] rounded-xl transition-colors cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Manage Colleges</span>
              </button>
              <button
                type="button"
                onClick={fetchUsers}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer"
                title="Refresh directory"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#4B9C93]" : ""}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          {/* Directory Panel */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden">
            {/* Filter / Search Bar */}
            <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-[#F8FAFC]">
              {/* Search Box */}
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by name, email, company, college..."
                  className="w-full pl-10 pr-9 py-2.5 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#4B9C93] focus:ring-1 focus:ring-[#4B9C93]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setPage(1);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-3">
                {/* Student Community Tag Filter (Visible strictly in Students tab) */}
                {isStudentTab && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Honor:
                    </span>
                    <select
                      value={selectedTagFilter}
                      onChange={(e) => {
                        setSelectedTagFilter(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter students by community honor"
                      className="text-xs font-semibold text-gray-800 bg-white border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#4B9C93] shadow-2xs cursor-pointer"
                    >
                      {STUDENT_TAG_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Pass-Out Year Filter (Visible strictly in Students tab) */}
                {isStudentTab && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-gray-400" />
                      <span>Pass-out:</span>
                    </span>
                    <select
                      value={selectedYearFilter}
                      onChange={(e) => {
                        setSelectedYearFilter(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter students by pass-out year"
                      className="text-xs font-semibold text-gray-800 bg-white border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#4B9C93] shadow-2xs cursor-pointer"
                    >
                      {GRADUATION_YEAR_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Status Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                    Status:
                  </span>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter by account status"
                    className="text-xs font-semibold text-gray-800 bg-white border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#4B9C93] shadow-2xs cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="verified">Verified Only</option>
                    <option value="unverified">Unverified Only</option>
                  </select>
                </div>

                {/* Per Page */}
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                    Show:
                  </span>
                  <select
                    value={limit}
                    onChange={(e) => {
                      setLimit(Number(e.target.value));
                      setPage(1);
                    }}
                    aria-label="Accounts per page"
                    className="text-xs font-semibold text-gray-800 bg-white border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#4B9C93] shadow-2xs cursor-pointer"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </div>

                {(searchQuery || statusFilter !== "all" || selectedTagFilter !== "all" || selectedYearFilter !== "all" || activeRole !== "all") && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-800 underline cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>

            {/* Users Directory Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-gray-600">
                <thead className="bg-[#F9FAFB] text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100">
                  <tr>
                    <th className="py-3.5 px-6">User / Account</th>
                    <th className="py-3.5 px-6">Account Role</th>
                    <th className="py-3.5 px-6">Organization / Details</th>
                    <th className="py-3.5 px-6">Student Community Tag</th>
                    <th className="py-3.5 px-6 text-right">Status / Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-gray-400">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#4B9C93]">
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Loading platform accounts...</span>
                        </div>
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-gray-400">
                        <div className="max-w-sm mx-auto">
                          <Users className="w-8 h-8 mx-auto text-gray-300 mb-2" />
                          <p className="font-semibold text-gray-700 text-sm">No accounts found</p>
                          <p className="text-xs text-gray-400 mt-1">
                            No users matched the current filters and search criteria.
                          </p>
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="mt-3 text-xs font-bold text-[#4B9C93] hover:underline cursor-pointer"
                          >
                            Reset all filters
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    users.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* User Identity */}
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <img
                              src={st.avatar}
                              alt={st.name}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-100 shrink-0 bg-slate-50"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-gray-900 text-sm flex items-center gap-2 truncate">
                                <span>{st.name}</span>
                              </div>
                              <div className="text-xs text-gray-500 font-mono truncate">{st.email}</div>
                              {st.phone ? (
                                <div className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                                  <Phone className="w-3 h-3 text-gray-400" />
                                  <span>{st.phone}</span>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>

                        {/* Account Role Badge (Student, Company, College, Admin) */}
                        <td className="py-4 px-6">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border capitalize ${
                              ROLE_BADGES[st.role] || "bg-gray-100 text-gray-700 border-gray-200"
                            }`}
                          >
                            {st.role === "student" && <GraduationCap className="w-3.5 h-3.5" />}
                            {st.role === "company" && <Building2 className="w-3.5 h-3.5" />}
                            {st.role === "admin" && <Shield className="w-3.5 h-3.5" />}
                            <span>{st.roles?.join(', ') || st.role}</span>
                          </span>
                          {st.roles && <details className="mt-2 text-xs space-y-2">
                            <summary className="cursor-pointer text-teal-700 font-semibold">Manage access</summary>
                            {st.isStudent && ['admin','ambassador'].map(role => {
                              const assigned = st.roles.includes(role);
                              const status = st.applications?.find(a => a.requestedRole === role)?.status;
                              const action = assigned ? 'revoke' : 'grant';
                              return <div key={role} className="capitalize">{role} · {status || (assigned ? 'approved' : 'not applied')}
                                {status !== 'rejected' && <button className="ml-2 text-teal-700 font-bold capitalize cursor-pointer"
                                  onClick={() => manage(st,action,role)}>{action}</button>}
                              </div>;
                            })}
                            <p>Account · {st.accountStatus}</p>
                            {['active','disabled','suspended'].filter(s => s !== st.accountStatus).map(s =>
                              <button key={s} className="mr-2 text-teal-700" onClick={() => manage(st,'set status',s)}>Set {s}</button>)}
                          </details>}
                        </td>

                        {/* Role-Specific Details (Missing fields omitted cleanly) */}
                        <td className="py-4 px-6 text-xs text-gray-600">
                          {/* Student Details */}
                          {st.isStudent && (
                            <div className="space-y-1">
                              {st.college ? (
                                <div className="font-semibold text-gray-800">{st.college}</div>
                              ) : null}
                              {st.branch || st.course ? (
                                <div className="text-gray-500 text-[11px]">{st.branch || st.course}</div>
                              ) : null}
                              {st.graduationYear ? (
                                <div className="text-gray-500 text-[11px] font-medium flex items-center gap-1">
                                  <Calendar className="w-3 h-3 text-gray-400" />
                                  <span>Pass-out: {st.graduationYear}</span>
                                </div>
                              ) : (
                                <div className="text-gray-400 text-[10px] italic">Pass-out: Not specified</div>
                              )}
                              <div className="flex items-center gap-2 pt-0.5">
                                <span className="font-mono font-bold text-[11px] text-[#0D9488] bg-[#CCFBF1] px-2 py-0.5 rounded-md">
                                  ★ {formatStarCount(st.starCount)}
                                </span>
                                {st.collegeIdVerified ? (
                                  <span className="text-[10px] font-semibold text-[#0F5A51] bg-[#E6F7F3] px-2 py-0.5 rounded-md">
                                    ID Verified
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          )}

                          {/* Company Details */}
                          {st.isCompany && (
                            <div className="space-y-1">
                              {st.companyName ? (
                                <div className="font-bold text-gray-900 text-sm">{st.companyName}</div>
                              ) : null}
                              <div className="flex flex-wrap items-center gap-1.5">
                                {st.industry ? (
                                  <span className="px-2 py-0.5 bg-gray-100 rounded text-[11px] font-medium text-gray-700">
                                    {st.industry}
                                  </span>
                                ) : null}
                                {st.companySize ? (
                                  <span className="text-[11px] text-gray-500">{st.companySize}</span>
                                ) : null}
                              </div>
                              {st.website ? (
                                <div>
                                  <a
                                    href={st.website.startsWith("http") ? st.website : `https://${st.website}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-[#4B9C93] hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <span>{st.website.replace(/^https?:\/\/(www\.)?/, "")}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              ) : null}
                              {st.location ? (
                                <div className="text-[11px] text-gray-400">{st.location}</div>
                              ) : null}
                            </div>
                          )}

                          {/* College Details (if existing in All Users) */}
                          {st.isCollege && (
                            <div className="space-y-1">
                              {st.collegeProfileName ? (
                                <div className="font-bold text-gray-900">{st.collegeProfileName}</div>
                              ) : null}
                              {st.collegeType ? (
                                <div className="text-gray-500 text-[11px]">{st.collegeType}</div>
                              ) : null}
                              {st.website ? (
                                <div>
                                  <a
                                    href={st.website.startsWith("http") ? st.website : `https://${st.website}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-amber-700 hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <span>{st.website.replace(/^https?:\/\/(www\.)?/, "")}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              ) : null}
                            </div>
                          )}

                          {/* Admin Details */}
                          {st.isAdmin && (
                            <div className="space-y-1">
                              <div className="font-semibold text-gray-800">
                                {st.headline || "Platform Administrator"}
                              </div>
                              <div className="flex items-center gap-2">
                                {st.twoFactorEnabled ? (
                                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                                    2FA Active
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-gray-400">Standard Auth</span>
                                )}
                                <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md">
                                  Core Privileges
                                </span>
                              </div>
                            </div>
                          )}
                        </td>

                        {/* Student Community Tag Governance */}
                        <td className="py-4 px-6">
                          {st.isStudent ? (
                            <div className="flex items-center gap-2">
                              <StudentRoleTag tag={st.roleTag} size="xs" />
                              <select
                                value={st.roleTag}
                                onChange={(e) => handleTagChange(st.id, e.target.value)}
                                disabled={updatingTag === st.id}
                                aria-label={`Assign honor for ${st.name}`}
                                className="text-xs font-semibold text-gray-800 bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-[#4B9C93] focus:ring-1 focus:ring-[#4B9C93] shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <option value="Student">Student (Default)</option>
                                <option value="Contributor">Contributor</option>
                                <option value="Promoter">Promoter</option>
                                <option value="Ambassador">Ambassador</option>
                                <option value="Maintainer">Maintainer</option>
                                <option value="Admin">Admin</option>
                              </select>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400 font-medium italic">
                              Not applicable
                            </span>
                          )}
                        </td>

                        {/* Status & Joined Date */}
                        <td className="py-4 px-6 text-right">
                          <div>
                            {st.isVerified ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Verified</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-600">
                                <span>Active</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-400 mt-1">Joined {st.joined}</div>
                          <div className="mt-2 inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUserDetailModal(st.id, "view")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E6F7F3] hover:bg-[#d2f2ea] text-[#0F5A51] border border-[#4B9C93]/30 text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openUserDetailModal(st.id, "edit")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            {!st.isAdmin && !(st.roles || []).includes("admin") && (
                              <button
                                type="button"
                                onClick={() => setDeleteTargetUser(st)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="p-4 sm:p-6 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-white">
              <div className="text-xs text-gray-500">
                {pagination.total > 0 ? (
                  <span>
                    Showing{" "}
                    <strong className="text-gray-900">
                      {(pagination.page - 1) * pagination.limit + 1}
                    </strong>{" "}
                    to{" "}
                    <strong className="text-gray-900">
                      {Math.min(pagination.page * pagination.limit, pagination.total)}
                    </strong>{" "}
                    of <strong className="text-gray-900">{pagination.total}</strong> platform accounts
                  </span>
                ) : (
                  <span>0 accounts found</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={pagination.page <= 1 || loading}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>

                <span className="text-xs font-bold text-gray-700 px-2">
                  Page {pagination.page} of {pagination.totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  disabled={pagination.page >= pagination.totalPages || loading}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {deleteTargetUser && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-gray-100 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                      Permanent Deletion
                    </span>
                    <h3 className="text-base font-bold text-gray-900 mt-1.5">
                      Delete {deleteTargetUser.name}?
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={deletingUser}
                    onClick={() => setDeleteTargetUser(null)}
                    className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                  This will permanently remove <strong>{deleteTargetUser.email}</strong> and all of their{" "}
                  {deleteTargetUser.isCompany ? "internships, applications, messages, and files" : "profile, applications, verifications, messages, and files"}{" "}
                  from the system. This action cannot be undone.
                </p>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    disabled={deletingUser}
                    onClick={() => setDeleteTargetUser(null)}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletingUser}
                    onClick={async () => {
                      setDeletingUser(true);
                      try {
                        const res = await adminService.deleteUser(deleteTargetUser.id);
                        setToastMessage(res?.message || `Deleted ${deleteTargetUser.name}.`);
                        setDeleteTargetUser(null);
                        fetchUsers();
                      } catch (err) {
                        setToastMessage(err?.message || "Failed to delete account.");
                      } finally {
                        setDeletingUser(false);
                        setTimeout(() => setToastMessage(""), 3500);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{deletingUser ? "Deleting..." : "Delete Permanently"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {detailModalUser && (
            <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-100 bg-[#F8FAFC]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {detailModalUser.profileIcon ? (
                      <img
                        src={detailModalUser.profileIcon}
                        alt={detailModalUser.name || "Profile picture"}
                        className="w-12 h-12 rounded-xl object-cover border border-gray-200 shrink-0 bg-white"
                      />
                    ) : (
                      <div
                        title="No profile picture uploaded"
                        className="w-12 h-12 rounded-xl bg-[#4B9C93]/15 text-[#0F5A51] border border-[#4B9C93]/25 flex items-center justify-center font-bold text-base shrink-0"
                      >
                        {(detailModalUser.name || "U").charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-gray-900 truncate">
                        {detailModalMode === "edit" ? "Edit User Details" : "User Details"}
                        {detailModalUser.name ? ` — ${detailModalUser.name}` : ""}
                      </h3>
                      {detailModalUser.email && (
                        <p className="text-xs text-gray-500 truncate mt-0.5">
                          {detailModalUser.email}
                          {typeof detailModalUser.completionPercentage === "number"
                            ? ` · Profile ${detailModalUser.completionPercentage}% complete`
                            : ""}
                          {!detailModalUser.profileIcon
                            ? " · No profile photo"
                            : detailModalUser.profilePhotoFaceVerified === false ||
                              (/googleusercontent\.com/i.test(String(detailModalUser.profileIcon)) &&
                                detailModalUser.profilePhotoFaceVerified !== true)
                            ? " · Unverified profile photo"
                            : ""}
                        </p>
                      )}
                      {typeof detailModalUser.completionPercentage === "number" &&
                        detailModalUser.completionPercentage < 100 &&
                        (() => {
                          const missing =
                            Array.isArray(detailModalUser.missingProfileFields) &&
                            detailModalUser.missingProfileFields.length > 0
                              ? detailModalUser.missingProfileFields
                              : String(detailModalUser.role || "student").toLowerCase() === "student"
                              ? getMissingStudentProfileFields(detailModalUser)
                              : [];
                          return missing.length > 0 ? (
                            <p className="text-[11px] font-medium text-amber-700 mt-0.5">
                              Missing for 100%: {missing.map((f) => formatMissingFieldWithWeight(f)).join(", ")}
                            </p>
                          ) : null;
                        })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!loadingDetail && detailForm && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailError("");
                          setDetailModalMode((prev) => (prev === "view" ? "edit" : "view"));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
                      >
                        {detailModalMode === "view" ? (
                          <>
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDetailModalUser(null);
                        setDetailForm(null);
                        setDetailError("");
                      }}
                      className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
                      aria-label="Close user details modal"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="p-6 overflow-y-auto space-y-5">
                  {detailError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                      {detailError}
                    </div>
                  )}

                  {loadingDetail ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs font-semibold text-gray-500">
                      <Loader2 className="w-4 h-4 animate-spin text-[#4B9C93]" />
                      <span>Loading user details...</span>
                    </div>
                  ) : detailModalMode === "view" && detailModalUser ? (
                    <div className="space-y-5 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-4">
                        <div>
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Full Name</span>
                          <p className="font-bold text-gray-900 mt-0.5">{detailModalUser.name || "—"}</p>
                        </div>
                        <div>
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Username</span>
                          <p className="font-semibold text-gray-800 mt-0.5">
                            {detailModalUser.username ? `@${detailModalUser.username}` : "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Email</span>
                          <p className="font-semibold text-gray-800 mt-0.5 flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5 text-gray-400" />
                            <span>{detailModalUser.email || "—"}</span>
                          </p>
                        </div>
                        <div>
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Phone</span>
                          <p className="font-semibold text-gray-800 mt-0.5">{detailModalUser.phone || "—"}</p>
                        </div>
                        <div>
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Location</span>
                          <p className="font-semibold text-gray-800 mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-gray-400" />
                            <span>{detailModalUser.location || "—"}</span>
                          </p>
                        </div>
                        <div>
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Roles &amp; Tag</span>
                          <p className="font-semibold text-gray-800 mt-0.5">
                            {(Array.isArray(detailModalUser.roles) && detailModalUser.roles.length
                              ? detailModalUser.roles
                              : [detailModalUser.role || "student"]
                            ).join(", ")}
                            {detailModalUser.roleTag ? ` · Tag: ${detailModalUser.roleTag}` : ""}
                          </p>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Headline</span>
                          <p className="font-semibold text-gray-800 mt-0.5">{detailModalUser.headline || "—"}</p>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-gray-400 font-semibold uppercase text-[10px]">Bio</span>
                          <p className="text-gray-700 mt-0.5 whitespace-pre-wrap">{detailModalUser.bio || "—"}</p>
                        </div>
                      </div>

                      {String(detailModalUser.role || "student").toLowerCase() === "student" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-4">
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">College</span>
                            <p className="font-semibold text-gray-900 mt-0.5">{detailModalUser.college || "—"}</p>
                          </div>
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Course / Branch</span>
                            <p className="font-semibold text-gray-800 mt-0.5">
                              {[detailModalUser.course, detailModalUser.branch].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Graduation Year</span>
                            <p className="font-semibold text-gray-800 mt-0.5">{detailModalUser.graduationYear || "—"}</p>
                          </div>
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Experience Level</span>
                            <p className="font-semibold text-gray-800 mt-0.5">{detailModalUser.experienceLevel || "—"}</p>
                          </div>
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Verification Flags</span>
                            <p className="font-semibold text-gray-800 mt-0.5">
                              Email: {detailModalUser.emailVerified ? "Verified" : "No"} · ID:{" "}
                              {detailModalUser.collegeIdVerified ? "Verified" : "No"} · Grad Year:{" "}
                              {detailModalUser.graduationYearVerified ? "Locked" : "Unlocked"}
                            </p>
                          </div>
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Resume</span>
                            <p className="mt-0.5">
                              {detailModalUser.resumeUrl ? (
                                <a
                                  href={detailModalUser.resumeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#4B9C93] font-semibold hover:underline inline-flex items-center gap-1"
                                >
                                  <span>View Resume</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                "—"
                              )}
                            </p>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Interests</span>
                            <p className="text-gray-800 mt-0.5">
                              {Array.isArray(detailModalUser.interests) && detailModalUser.interests.length
                                ? detailModalUser.interests.join(", ")
                                : "—"}
                            </p>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Skills</span>
                            <p className="text-gray-800 mt-0.5">
                              {Array.isArray(detailModalUser.skills) && detailModalUser.skills.length
                                ? detailModalUser.skills.map((s) => (typeof s === "string" ? s : s?.name)).filter(Boolean).join(", ")
                                : "—"}
                            </p>
                          </div>
                        </div>
                      )}

                      {String(detailModalUser.role || "").toLowerCase() === "company" && detailModalUser.companyProfile && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-4">
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Company Name</span>
                            <p className="font-bold text-gray-900 mt-0.5">{detailModalUser.companyProfile.companyName || "—"}</p>
                          </div>
                          <div>
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">Industry / Size</span>
                            <p className="font-semibold text-gray-800 mt-0.5">
                              {[detailModalUser.companyProfile.industryType, detailModalUser.companyProfile.companySize].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-gray-400 font-semibold uppercase text-[10px]">About Company</span>
                            <p className="text-gray-700 mt-0.5 whitespace-pre-wrap">{detailModalUser.companyProfile.aboutCompany || "—"}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : detailForm ? (
                    <form onSubmit={handleSaveUserDetail} className="space-y-4 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">Full Name</label>
                          <input
                            type="text"
                            value={detailForm.name}
                            onChange={(e) => setDetailForm((f) => ({ ...f, name: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">Username</label>
                          <input
                            type="text"
                            value={detailForm.username}
                            onChange={(e) => setDetailForm((f) => ({ ...f, username: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">Email</label>
                          <input
                            type="email"
                            value={detailForm.email}
                            onChange={(e) => setDetailForm((f) => ({ ...f, email: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">Phone</label>
                          <input
                            type="text"
                            value={detailForm.phone}
                            onChange={(e) => setDetailForm((f) => ({ ...f, phone: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">Location</label>
                          <input
                            type="text"
                            value={detailForm.location}
                            onChange={(e) => setDetailForm((f) => ({ ...f, location: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">Headline</label>
                          <input
                            type="text"
                            value={detailForm.headline}
                            onChange={(e) => setDetailForm((f) => ({ ...f, headline: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                          />
                        </div>
                      </div>

                      {String(detailModalUser?.role || "student").toLowerCase() === "student" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-gray-100">
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">College</label>
                            <input
                              type="text"
                              value={detailForm.college}
                              onChange={(e) => setDetailForm((f) => ({ ...f, college: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Course</label>
                            <input
                              type="text"
                              value={detailForm.course}
                              onChange={(e) => setDetailForm((f) => ({ ...f, course: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Branch</label>
                            <input
                              type="text"
                              value={detailForm.branch}
                              onChange={(e) => setDetailForm((f) => ({ ...f, branch: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Graduation Year</label>
                            <input
                              type="number"
                              min="1900"
                              max="2200"
                              value={detailForm.graduationYear}
                              onChange={(e) => setDetailForm((f) => ({ ...f, graduationYear: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Experience Level</label>
                            <input
                              type="text"
                              value={detailForm.experienceLevel}
                              onChange={(e) => setDetailForm((f) => ({ ...f, experienceLevel: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Interests (comma-separated)</label>
                            <input
                              type="text"
                              value={detailForm.interests}
                              onChange={(e) => setDetailForm((f) => ({ ...f, interests: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={detailForm.emailVerified}
                                onChange={(e) => setDetailForm((f) => ({ ...f, emailVerified: e.target.checked }))}
                                className="rounded border-gray-300 text-[#4B9C93]"
                              />
                              <span className="font-semibold text-gray-700">Email Verified</span>
                            </label>
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={detailForm.collegeIdVerified}
                                onChange={(e) => setDetailForm((f) => ({ ...f, collegeIdVerified: e.target.checked }))}
                                className="rounded border-gray-300 text-[#4B9C93]"
                              />
                              <span className="font-semibold text-gray-700">ID Verified</span>
                            </label>
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={detailForm.graduationYearVerified}
                                onChange={(e) => setDetailForm((f) => ({ ...f, graduationYearVerified: e.target.checked }))}
                                className="rounded border-gray-300 text-[#4B9C93]"
                              />
                              <span className="font-semibold text-gray-700">Lock Graduation Year</span>
                            </label>
                            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={detailForm.profilePhotoFaceVerified}
                                onChange={(e) => setDetailForm((f) => ({ ...f, profilePhotoFaceVerified: e.target.checked }))}
                                className="rounded border-gray-300 text-[#4B9C93]"
                              />
                              <span className="font-semibold text-gray-700">Profile Photo Verified</span>
                            </label>
                          </div>
                        </div>
                      )}

                      {String(detailModalUser?.role || "").toLowerCase() === "company" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-gray-100">
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Company Name</label>
                            <input
                              type="text"
                              value={detailForm.companyName}
                              onChange={(e) => setDetailForm((f) => ({ ...f, companyName: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-gray-700 mb-1">Industry Type</label>
                            <input
                              type="text"
                              value={detailForm.companyIndustry}
                              onChange={(e) => setDetailForm((f) => ({ ...f, companyIndustry: e.target.value }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={detailForm.companyVerified}
                                onChange={(e) => setDetailForm((f) => ({ ...f, companyVerified: e.target.checked }))}
                                className="rounded border-gray-300 text-[#4B9C93]"
                              />
                              <span className="font-semibold text-gray-700">Company Verified</span>
                            </label>
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block font-semibold text-gray-700 mb-1">Bio</label>
                        <textarea
                          rows={3}
                          value={detailForm.bio}
                          onChange={(e) => setDetailForm((f) => ({ ...f, bio: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => setDetailModalMode("view")}
                          className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingDetail}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {savingDetail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>{savingDetail ? "Saving..." : "Save Changes"}</span>
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {showCollegesModal && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-gray-100">
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                  <div>
                    <h3 className="text-base font-bold text-gray-900">Manage Colleges</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Remove duplicate/invalid colleges (e.g. CET) or merge them into another college.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCollegesModal(false)}
                    className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-6 overflow-y-auto space-y-3">
                  {loadingColleges ? (
                    <p className="text-xs text-gray-500 py-6 text-center">Loading colleges...</p>
                  ) : collegesList.length === 0 ? (
                    <p className="text-xs text-gray-500 py-6 text-center">No colleges stored in database.</p>
                  ) : (
                    collegesList.map((col) => {
                      const mergeInto = mergeTargets[col.name] || "";
                      const otherChoices = collegesList.filter((other) => other.name !== col.name);
                      return (
                        <div
                          key={col.name}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-gray-100 bg-gray-50/70"
                        >
                          <div className="min-w-0 flex-1">
                            {editingCollegeName === col.name ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={editingCollegeDraft}
                                  onChange={(e) => setEditingCollegeDraft(e.target.value)}
                                  placeholder="Enter college name"
                                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#4B9C93]"
                                />
                                <button
                                  type="button"
                                  disabled={savingCollege === col.name || !editingCollegeDraft.trim()}
                                  onClick={async () => {
                                    const nextName = editingCollegeDraft.trim();
                                    if (!nextName) return;
                                    setSavingCollege(col.name);
                                    try {
                                      const res = await adminService.updateCollege({
                                        name: col.name,
                                        newName: nextName,
                                      });
                                      setCollegesList(Array.isArray(res?.data?.colleges) ? res.data.colleges : []);
                                      setEditingCollegeName("");
                                      setEditingCollegeDraft("");
                                      setToastMessage(res?.message || `Updated "${col.name}" to "${nextName}".`);
                                      fetchUsers();
                                    } catch (err) {
                                      setToastMessage(err?.message || "Failed to update college name.");
                                    } finally {
                                      setSavingCollege("");
                                      setTimeout(() => setToastMessage(""), 3500);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>{savingCollege === col.name ? "Saving..." : "Save"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCollegeName("");
                                    setEditingCollegeDraft("");
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 text-xs font-semibold hover:bg-gray-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <p className="text-sm font-bold text-gray-900 truncate">
                                {col.name}
                                {col.shortName ? (
                                  <span className="ml-2 text-xs font-semibold text-[#0D9488] bg-[#CCFBF1] px-2 py-0.5 rounded-full">
                                    {col.shortName}
                                  </span>
                                ) : null}
                              </p>
                            )}
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {col.studentCount} {col.studentCount === 1 ? "student" : "students"}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {editingCollegeName !== col.name && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCollegeName(col.name);
                                  setEditingCollegeDraft(col.name);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 text-xs font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                            )}
                            {otherChoices.length > 0 && (
                              <select
                                value={mergeInto}
                                onChange={(e) =>
                                  setMergeTargets((prev) => ({ ...prev, [col.name]: e.target.value }))
                                }
                                className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-700 max-w-[180px]"
                              >
                                <option value="">Delete (clear field)</option>
                                {otherChoices.map((choice) => (
                                  <option key={choice.name} value={choice.name}>
                                    Merge → {choice.name}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={removingCollege === col.name}
                              onClick={async () => {
                                setRemovingCollege(col.name);
                                try {
                                  const res = await adminService.deleteCollege({
                                    name: col.name,
                                    mergeInto,
                                  });
                                  setCollegesList(Array.isArray(res?.data?.colleges) ? res.data.colleges : []);
                                  setToastMessage(res?.message || `Removed ${col.name}`);
                                  fetchUsers();
                                } catch (err) {
                                  setToastMessage(err?.message || "Failed to remove college.");
                                } finally {
                                  setRemovingCollege("");
                                  setTimeout(() => setToastMessage(""), 3500);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{mergeInto ? "Merge" : "Remove"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function AdminUsersPage() {
  const dialog = useDialog();
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F7F9F9] flex items-center justify-center p-8 text-sm font-semibold text-gray-500">
          Loading user directory...
        </div>
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}
