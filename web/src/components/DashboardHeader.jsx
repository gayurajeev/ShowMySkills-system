"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Heart,
  Bell,
  PlusCircle,
  ShieldCheck,
  Menu,
  User,
  Settings,
  HelpCircle,
  LogOut,
  Rocket,
  Star,
  CheckCircle2,
  ExternalLink,
  Building2,
  ChevronDown,
} from "lucide-react";
import { useSidebar } from "@/context/SidebarContext";
import StudentVerificationReminderModal from "@/components/StudentVerificationReminderModal";
import { notificationService, authService, tokenStorage } from "@/services/apiClient";
import { getUserRole, useAuth } from "@/hooks/useAuth";
import {
  LOGIN_VERIFICATION_REMINDER_DURATION_MS,
  clearLoginVerificationReminderState,
  consumeLoginVerificationReminder,
} from "@/features/verification/verificationUtils.mjs";
import { NotificationList } from "@/features/notifications/NotificationList.mjs";
import {
  markNotificationRead,
  markNotificationsRead,
  uniqueNotifications,
} from "@/features/notifications/notificationUtils.mjs";

function GitHubStarPill({ count }) {
  return (
    <a
      href="https://github.com/xyphx/ShowMySkills-system"
      target="_blank"
      rel="noopener noreferrer"
      title="Star ShowMySkills on GitHub"
      className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-gray-800 bg-[#F8FAFC] hover:bg-slate-100 border border-gray-200 rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 transition-colors shrink-0"
    >
      <svg className="w-3.5 h-3.5 fill-current text-gray-900" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        />
      </svg>
      <span className="h-3 w-[1px] bg-gray-300" />
      <span className="inline-flex items-center gap-1">
        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
        <span className="tabular-nums font-bold">{count}</span>
      </span>
    </a>
  );
}

export default function DashboardHeader({
  title,
  subtitle,
}) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const { toggleSidebar } = useSidebar();

  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [githubStarCount, setGithubStarCount] = useState(8);

  useEffect(() => {
    let active = true;
    fetch("https://api.github.com/repos/xyphx/ShowMySkills-system")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.stargazers_count != null) {
          setGithubStarCount(data.stargazers_count);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const [planToast, setPlanToast] = useState("");
  const [showVerifyReminder, setShowVerifyReminder] = useState(false);
  const verifyTimerRef = useRef(null);
  const { user, authResolved, hasSession } = useAuth();

  const dismissVerifyReminder = useCallback(() => {
    if (verifyTimerRef.current) {
      clearTimeout(verifyTimerRef.current);
      verifyTimerRef.current = null;
    }
    setShowVerifyReminder(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    notificationService.list().then((res) => {
      if (isMounted && res && Array.isArray(res)) {
        setNotifications(uniqueNotifications(res));
      }
    }).catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);


  const notifRef = useRef(null);
  const profileRef = useRef(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const handleMarkAllRead = () => {
    setNotifications((previous) => markNotificationsRead(previous));
    notificationService.markRead().catch(() => {});
  };

  const handleMarkRead = (notificationId) => {
    setNotifications((previous) => markNotificationRead(previous, notificationId));
    notificationService.markRead(notificationId).catch(() => {});
  };

  // Handle role sign-out and session cleanup, redirecting to public landing page (/)
  const handleLogout = async () => {
    setShowProfileMenu(false);
    clearLoginVerificationReminderState(
      typeof sessionStorage !== "undefined" ? sessionStorage : null
    );
    try {
      await authService.logout();
    } catch (err) {
      console.error("Logout error:", err);
      tokenStorage.clearTokens();
      if (typeof window !== "undefined") {
        localStorage.removeItem("user");
        sessionStorage.removeItem("user");
      }
    }
    window.location.href = "/";
  };

  // Redirect unauthenticated sessions away from protected routes (e.g. after logout or on browser Back)
  useEffect(() => {
    if (authResolved && !hasSession) {
      const isProtected =
        pathname.startsWith("/admin") ||
        pathname.startsWith("/company") ||
        pathname.startsWith("/college") ||
        pathname.startsWith("/student") ||
        pathname === "/profile" ||
        pathname === "/settings";

      if (isProtected) {
        window.location.replace("/login");
      }
    }
  }, [authResolved, hasSession, pathname]);

  // Show a temporary 3-second verification reminder once after login for unverified students
  useEffect(() => {
    if (!authResolved || !hasSession || !user) return;
    const storage = typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (!consumeLoginVerificationReminder(user, storage)) return;

    setShowVerifyReminder(true);
    verifyTimerRef.current = setTimeout(() => {
      verifyTimerRef.current = null;
      setShowVerifyReminder(false);
    }, LOGIN_VERIFICATION_REMINDER_DURATION_MS);

    return () => {
      if (verifyTimerRef.current) {
        clearTimeout(verifyTimerRef.current);
        verifyTimerRef.current = null;
      }
    };
  }, [authResolved, hasSession, user]);

  const routeRole = pathname.startsWith("/company")
    ? "company"
    : pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/college")
    ? "college"
    : pathname.startsWith("/student")
    ? "student"
    : null;
  const userRole = getUserRole(user);
  const companyName = userRole === "company"
    ? user.companyProfile?.companyName?.trim() || user.name?.trim()
    : null;
  const role = authResolved && !hasSession
    ? "guest"
    : routeRole === "company" ? "company" : userRole || routeRole;

  const displayTitle =
    title ||
    (role == null
      ? ""
      : role === "guest"
      ? "Explore Opportunities"
      : role === "company"
      ? (companyName ? `Welcome back, ${companyName}` : "Welcome back")
      : role === "admin"
      ? "Admin Command Center"
      : role === "college"
      ? (user?.collegeProfile?.collegeName ? `Welcome back, ${user.collegeProfile.collegeName}` : (user?.name ? `Welcome back, ${user.name}` : "Welcome back"))
      : (user?.name ? `Welcome back, ${user.name}` : "Welcome back"));

  const displaySubtitle =
    subtitle !== undefined
      ? subtitle
      : role == null
      ? null
      : role === "guest"
      ? "Browse verified tech internships, peer projects, and student innovators"
      : role === "company"
      ? "Track applicant pipelines and discover top campus engineers"
      : role === "admin"
      ? null
      : "Here's how your profile is performing this week";

  return (
    <>
    <header
      id="dashboard-header"
      className="sticky top-0 z-[60] px-4 sm:px-8 py-2.5 sm:py-3 flex items-center justify-between border-b border-gray-100 bg-[#F7F9F9]/85 backdrop-blur-md shrink-0"
    >
      {/* ──── Left: Hamburger Button + Greeting ──── */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        {/* Mobile Hamburger Drawer Trigger */}
        <button
          onClick={toggleSidebar}
          aria-label="Toggle navigation menu"
          id="mobile-sidebar-toggle-btn"
          className="md:hidden p-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-100 text-gray-700 transition-colors cursor-pointer shadow-2xs shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0 pr-1">
          <h1 className="text-sm sm:text-xl font-bold text-gray-900 leading-tight truncate">
            {displayTitle}
          </h1>
          {displaySubtitle && (
            <p className="text-[10px] sm:text-xs text-gray-500 font-medium mt-0.5 line-clamp-1 truncate">
              {displaySubtitle}
            </p>
          )}
        </div>
      </div>

      {/* ──── Right: Action Controls ──── */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {role == null ? null : role === "guest" ? (
          <>
            <Link
              href="/login"
              id="header-guest-login-btn"
              className="px-2.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold text-[#4B9C93] border border-[#4B9C93] hover:bg-[#4B9C93]/5 transition-colors cursor-pointer whitespace-nowrap"
            >
              Log In
            </Link>
            <Link
              href="/signup"
              id="header-guest-signup-btn"
              className="px-2.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold text-white bg-[#4B9C93] hover:bg-[#3d867e] shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign Up
            </Link>
          </>
        ) : role === "company" ? (
          <>
            <GitHubStarPill count={githubStarCount} />
            {/* Free Plan Badge */}
            <span
              id="header-company-plan-badge"
              className="inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold text-[#4B9C93] bg-[#E6F7F3] border border-[#4B9C93]/20 rounded-full px-2.5 sm:px-3.5 py-1 sm:py-1.5 shrink-0"
            >
              <Rocket className="w-3 h-3 text-[#4B9C93]" />
              <span>Free Plan</span>
            </span>

            {/* Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setShowNotifications((prev) => !prev)}
                id="header-notification-btn"
                aria-label="Notifications"
                className="relative w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full ring-2 ring-white" />
                )}
              </button>

              {/* Notification Popover */}
              {showNotifications && (
                <div className="absolute right-0 top-12 w-80 sm:w-88 bg-white rounded-2xl shadow-xl border border-gray-100 p-4 z-50">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                    <span className="font-bold text-sm text-gray-900">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-semibold text-[#4B9C93] hover:underline cursor-pointer"
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-gray-50 max-h-72 overflow-y-auto">
                    <NotificationList
                      notifications={notifications}
                      variant="popover"
                      onMarkRead={handleMarkRead}
                    />
                  </div>
                  <div className="pt-2 text-center border-t border-gray-100 mt-1">
                    <Link
                      href="/activity"
                      onClick={() => setShowNotifications(false)}
                      className="text-xs font-semibold text-[#4B9C93] hover:underline"
                    >
                      View all activity
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Company Avatar & Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu(false);
                  router.push("/company/profile");
                }}
                id="header-avatar-btn"
                aria-label="Open company profile"
                className="w-9 h-9 rounded-full bg-[#1F2937] text-white flex items-center justify-center text-xs font-bold cursor-pointer hover:ring-2 hover:ring-gray-700/30 transition-all shadow-xs overflow-hidden"
              >
                {user?.companyProfile?.logo || user?.profileIcon ? (
                  <img
                    src={user.companyProfile?.logo || user.profileIcon}
                    alt={user?.companyProfile?.companyName || user?.name || "Company Logo"}
                    className="w-full h-full object-cover"
                  />
                ) : user?.companyProfile?.companyName ? (
                  user.companyProfile.companyName.charAt(0).toUpperCase()
                ) : user?.name ? (
                  user.name.charAt(0).toUpperCase()
                ) : (
                  "CO"
                )}
              </button>
              <button
                type="button"
                aria-label="Company account menu"
                aria-expanded={showProfileMenu}
                onClick={() => setShowProfileMenu((previous) => !previous)}
                className="absolute -bottom-1 -right-1 rounded-full bg-white border border-slate-200 text-slate-700 p-0.5"
              >
                <ChevronDown className="w-3 h-3" />
              </button>

              {/* Profile Dropdown Menu */}
              {showProfileMenu && (
                <div className="absolute right-0 top-11 w-60 bg-white rounded-2xl shadow-xl border border-gray-100 p-2 z-50">
                  {/* User Info Header */}
                  <div className="p-3 bg-gray-50 rounded-xl mb-1.5">
                    <div className="font-bold text-xs text-gray-900 truncate">
                      {user?.companyProfile?.companyName || user?.name || "Company Account"}
                    </div>
                    <div className="text-[11px] text-gray-500 truncate">
                      {user?.email || "Account Active"}
                    </div>
                    <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-slate-200/70 px-2 py-0.5 rounded-full">
                      <Building2 className="w-2.5 h-2.5" />
                      Company Account
                    </span>
                    <span
                      className="mt-1.5 ml-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#4B9C93] bg-[#E6F7F3] px-2 py-0.5 rounded-full"
                    >
                      <Rocket className="w-2.5 h-2.5" />
                      Free Plan Active
                    </span>
                  </div>

                  {/* Menu Links */}
                  <div className="space-y-0.5">
                    <Link
                      href="/company/profile"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <Building2 className="w-4 h-4 text-gray-400" />
                      <span>My Profile</span>
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <Settings className="w-4 h-4 text-gray-400" />
                      <span>Account Settings</span>
                    </Link>
                    <Link
                      href="/help"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <HelpCircle className="w-4 h-4 text-gray-400" />
                      <span>Help & Support</span>
                    </Link>
                  </div>

                  <div className="my-1 border-t border-gray-100" />

                  <button
                    type="button"
                    onClick={handleLogout}
                    id="header-logout-btn"
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-4 h-4 text-red-500" />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : role === "admin" ? (
          <>
            {/* Interactive Admin Avatar & Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setShowProfileMenu((prev) => !prev)}
                id="header-avatar-btn"
                aria-label="Admin Profile Menu"
                className="w-9 h-9 rounded-full bg-[#A10C00] text-white flex items-center justify-center text-xs font-bold cursor-pointer hover:ring-2 hover:ring-red-700/30 transition-all shadow-xs overflow-hidden"
              >
                {user?.profileIcon ? (
                  <img
                    src={user.profileIcon}
                    alt={user?.name || "Admin Avatar"}
                    className="w-full h-full object-cover"
                  />
                ) : user?.name ? (
                  user.name.charAt(0).toUpperCase()
                ) : (
                  "AD"
                )}
              </button>

              {/* Profile Dropdown Menu */}
              {showProfileMenu && (
                <div className="absolute right-0 top-11 w-60 bg-white rounded-2xl shadow-xl border border-gray-100 p-2 z-50">
                  {/* User Info Header */}
                  <div className="p-3 bg-gray-50 rounded-xl mb-1.5">
                    <div className="font-bold text-xs text-gray-900 truncate">
                      {user?.name || "Admin User"}
                    </div>
                    <div className="text-[11px] text-gray-500 truncate">
                      {user?.email || "Account Active"}
                    </div>
                  </div>

                  {/* Menu Links */}
                  <div className="space-y-0.5">
                    <Link
                      href="/settings"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <Settings className="w-4 h-4 text-gray-400" />
                      <span>Account Settings</span>
                    </Link>
                  </div>

                  <div className="my-1 border-t border-gray-100" />

                  <button
                    type="button"
                    onClick={handleLogout}
                    id="header-logout-btn"
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-4 h-4 text-red-500" />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Default: Student Role */
          <>
            <GitHubStarPill count={githubStarCount} />
            {/* Free Plan Badge */}
            <span
              id="header-plan-badge"
              className="inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold text-[#4B9C93] bg-[#E6F7F3] border border-[#4B9C93]/20 rounded-full px-2.5 sm:px-3.5 py-1 sm:py-1.5 shrink-0"
            >
              <Rocket className="w-3 h-3 text-[#4B9C93]" />
              <span>Free Plan</span>
            </span>

            {/* Wishlist Button */}
            <Link
              href="/student/saved"
              id="header-wishlist-btn"
              aria-label="View saved internships wishlist"
              title={
                hasSession &&
                user &&
                !user.collegeIdVerified &&
                String(user.studentVerificationStatus || "").toLowerCase() !== "approved"
                  ? "Saved Internships (Student verification required)"
                  : "Saved Internships"
              }
              className="w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500 hover:text-[#4B9C93] transition-colors cursor-pointer group"
            >
              <Heart className="w-4 h-4 transition-transform group-hover:scale-110" />
            </Link>

            {/* Interactive Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setShowNotifications((prev) => !prev)}
                id="header-notification-btn"
                aria-label="View notifications"
                className="relative w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full ring-2 ring-white" />
                )}
              </button>

              {/* Notification Dropdown Panel */}
              {showNotifications && (
                <div className="absolute right-0 top-11 w-80 sm:w-88 bg-white rounded-2xl shadow-xl border border-gray-100 p-4 z-50">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-gray-900">Notifications</span>
                      {unreadCount > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-red-500 text-white">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-semibold text-[#4B9C93] hover:underline cursor-pointer"
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>

                  <div className="divide-y divide-gray-50 max-h-72 overflow-y-auto">
                    <NotificationList
                      notifications={notifications}
                      variant="dropdown"
                      onMarkRead={handleMarkRead}
                    />
                  </div>

                  <div className="pt-2 text-center border-t border-gray-100 mt-1">
                    <Link
                      href="/activity"
                      onClick={() => setShowNotifications(false)}
                      className="text-xs font-semibold text-[#4B9C93] hover:underline"
                    >
                      View all activity
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive User Avatar & Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setShowProfileMenu((prev) => !prev)}
                id="header-avatar-btn"
                aria-label="User Profile Menu"
                className="w-9 h-9 rounded-full bg-[#4B9C93] text-white flex items-center justify-center text-sm font-bold cursor-pointer hover:ring-2 hover:ring-[#4B9C93]/30 transition-all shadow-xs overflow-hidden"
              >
                {user?.profileIcon ? (
                  <img
                    src={user.profileIcon}
                    alt={user?.name || "Avatar"}
                    className="w-full h-full object-cover"
                  />
                ) : user?.name ? (
                  user.name.charAt(0).toUpperCase()
                ) : role === "admin" ? (
                  "A"
                ) : role === "company" ? (
                  "C"
                ) : role === "college" ? (
                  "U"
                ) : (
                  "S"
                )}
              </button>

              {/* Profile Dropdown Menu */}
              {showProfileMenu && (
                <div className="absolute right-0 top-11 w-60 bg-white rounded-2xl shadow-xl border border-gray-100 p-2 z-50">
                  {/* User Info Header */}
                  <div className="p-3 bg-gray-50 rounded-xl mb-1.5">
                    <div className="font-bold text-xs text-gray-900 truncate">
                      {user?.name || (role === "admin" ? "Admin User" : role === "company" ? "Company Account" : role === "college" ? "College Account" : "Student Profile")}
                    </div>
                    <div className="text-[11px] text-gray-500 truncate">
                      {user?.email || "Account Active"}
                    </div>
                    <span
                      className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#4B9C93] bg-[#E6F7F3] px-2 py-0.5 rounded-full"
                    >
                      <Rocket className="w-2.5 h-2.5" />
                      Free Plan Active
                    </span>
                  </div>

                  {/* Menu Links */}
                  <div className="space-y-0.5">
                    <Link
                      href="/profile"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <User className="w-4 h-4 text-gray-400" />
                      <span>My Profile</span>
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <Settings className="w-4 h-4 text-gray-400" />
                      <span>Account Settings</span>
                    </Link>
                    <Link
                      href="/help"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      <HelpCircle className="w-4 h-4 text-gray-400" />
                      <span>Help & Support</span>
                    </Link>
                  </div>

                  <div className="my-1 border-t border-gray-100" />

                  <button
                    type="button"
                    onClick={handleLogout}
                    id="header-logout-btn"
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-4 h-4 text-red-500" />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Plan Status Toast */}
      {planToast && (
        <div className="fixed top-16 right-6 sm:right-10 z-50 px-4 text-xs font-bold rounded-2xl  animate-in fade-in slide-in-from-top-2 flex items-center gap-2">
          
        </div>
      )}
    </header>
    <StudentVerificationReminderModal
      isOpen={showVerifyReminder && role === "student"}
      onClose={dismissVerifyReminder}
      onNavigate={dismissVerifyReminder}
    />
    </>
  );
}
