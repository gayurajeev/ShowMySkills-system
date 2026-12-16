"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { authService } from "@/services/apiClient";
import { getUserDashboardPath, getUserRole } from "@/hooks/useAuth";
import { markLoginVerificationReminderPending } from "@/features/verification/verificationUtils.mjs";
import GoogleContinue from "@/features/auth/GoogleContinue";

const roleConfigs = {
  student: {
    title: "Student  Log In",
    tagline: "Show your skills. Discover your\nopportunities.",
    emailLabel: "Email Address",
    emailPlaceholder: "you@university.edu",
    illustration: "",
    dashboardRoute: "/student/internships",
  },
  company: {
    title: "Company Log In",
    tagline: "Find the talent that brings your\nnext big idea to life.",
    emailLabel: "Office Email Address",
    emailPlaceholder: "hello@xyzcompany.com",
    illustration: "/SignIn/CompanyLogin.png",
    dashboardRoute: "/company/dashboard",
  },
  college: {
    title: "College Log In",
    tagline: "Improve placement outcomes and manage\nstudent talent with showmyskills.",
    emailLabel: "College Email Address",
    emailPlaceholder: "admin@college.edu",
    illustration: "/SignIn/CompanyLogin.png",
    dashboardRoute: "/college/dashboard",
  },
  admin: {
    title: "Admin Log In",
    tagline: "Manage and monitor platform\noutcomes with showmyskills",
    emailLabel: "Admin Email Address",
    emailPlaceholder: "admin@showmyskills.com",
    illustration: "/SignIn/AdminLogin.png",
    dashboardRoute: "/admin/dashboard",
  },
};

function maybeQueueStudentVerificationReminder(userData) {
  if (!userData || getUserRole(userData) !== "student") return;
  const verificationStatus = userData.studentVerificationStatus;
  const isApprovedStudent =
    verificationStatus === "approved" ||
    (!verificationStatus && Boolean(userData.collegeIdVerified));
  if (!isApprovedStudent) {
    markLoginVerificationReminderPending(
      typeof sessionStorage !== "undefined" ? sessionStorage : null
    );
  }
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRole = searchParams.get("role") || "student";
  
  const [activeRole, setActiveRole] = useState(
    roleConfigs[initialRole] ? initialRole : "student"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [challengeId, setChallengeId] = useState(null);
  const [factorCode, setFactorCode] = useState("");
  const [isHydrated, setIsHydrated] = useState(false);
  const submittingRef = useRef(false);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  useEffect(() => {
    setIsHydrated(true);
    // Preserve values typed or autofilled while SSR HTML was hydrating
    const preHydrationEmail = emailInputRef.current?.value;
    const preHydrationPassword = passwordInputRef.current?.value;
    if (preHydrationEmail) {
      setEmail((prev) => prev || preHydrationEmail);
    }
    if (preHydrationPassword) {
      setPassword((prev) => prev || preHydrationPassword);
    }
  }, []);

  const config = roleConfigs[activeRole];

  const handleRoleChange = (role) => {
    setActiveRole(role);
    setChallengeId(null);
    setFactorCode("");
    setError("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    submittingRef.current = true;

    setError("");
    setLoading(true);

    const normalizedEmail = (email || emailInputRef.current?.value || "").trim().toLowerCase();
    const submittedPassword = password || passwordInputRef.current?.value || "";

    try {
      const res = await authService.login(normalizedEmail, submittedPassword, activeRole,
        challengeId ? { challengeId, code: factorCode } : {});
      if (res?.data?.requiresTwoFactor) {
        setChallengeId(res.data.challengeId);
        submittingRef.current = false;
        setLoading(false);
        return;
      }
      maybeQueueStudentVerificationReminder(res?.data);
      const targetRoute = getUserDashboardPath(res?.data) || config.dashboardRoute;
      router.push(targetRoute);
    } catch (err) {
      // Keep browser/network details out of the user-facing form. They are
      // still useful to developers while diagnosing a failed request.
      console.error("Login request failed:", err);

      const status = err?.status || err?.data?.statusCode;
      const rawMsg = err?.data?.message || err?.message || "";
      const lowerMsg = String(rawMsg).toLowerCase();

      if (challengeId && status === 400) {
        setError(rawMsg || "The verification code is invalid or expired.");
      } else if (
        status === 403 ||
        err?.data?.code === "ROLE_MISMATCH" ||
        lowerMsg.includes("not registered as") ||
        lowerMsg.includes("account type")
      ) {
        setError(rawMsg || "This account is not registered for this account type. Choose the correct account type.");
      } else if (
        status === 401 ||
        status === 400 ||
        lowerMsg.includes("invalid") ||
        lowerMsg.includes("incorrect") ||
        lowerMsg.includes("password") ||
        lowerMsg.includes("credential")
      ) {
        setError("Email or password is incorrect.");
      } else if (
        status === 429 ||
        lowerMsg.includes("too many") ||
        lowerMsg.includes("rate limit")
      ) {
        setError("Too many login attempts. Please try again in a moment.");
      } else {
        // Friendly message for server, connection, database, or socket problems
        setError("We couldn’t sign you in right now. Please try again in a moment.");
      }
      submittingRef.current = false;
      setLoading(false);
    }
  };


  return (
    <div className="w-full max-w-[1240px] bg-[#4B9C93] relative flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-12">
      {/* ──── Left Side: Branding & Role Illustration ──── */}
      <div className="w-full lg:w-[440px] flex flex-col justify-between self-stretch z-10 py-2">
        <div>
          {/* Logo & Platform Name */}
          <Link href="/" className="inline-flex items-center gap-3.5 group mb-6">
            <img
              src="/logo.png"
              alt="ShowMySkills Logo"
              className="w-12 sm:w-[60px] h-auto object-contain"
            />
            <span className="text-white font-bold text-2xl sm:text-3xl tracking-tight">
              ShowMySkills
            </span>
          </Link>

          {/* Dynamic Headings */}
          <div className="mb-4 min-h-[92px]">
            <h1 className="text-white font-bold text-2xl sm:text-3xl lg:text-[28px] leading-tight mb-2 transition-opacity duration-200">
              {config.title}
            </h1>
            <p className="text-white/95 font-medium text-sm sm:text-base lg:text-[17px] leading-relaxed whitespace-pre-line transition-opacity duration-200">
              {config.tagline}
            </p>
          </div>
        </div>

        {/* Illustration with Subtle Shadow Ellipse */}
        <div className="relative w-full max-w-[420px] mx-auto mt-auto pt-2 flex flex-col items-center">
          <div className="relative w-full h-[220px] sm:h-[260px] lg:h-[300px]">
            {["student", "company", "admin"].map((roleKey) => {
              const roleItem = roleConfigs[roleKey];
              const isCurrent =
                activeRole === roleKey ||
                (activeRole === "college" && roleKey === "company");
              return (
                <img
                  key={roleKey}
                  src={roleItem.illustration}
                  alt={`${roleKey} illustration`}
                  aria-hidden={!isCurrent}
                  className={`absolute inset-0 w-full h-full object-contain drop-shadow-md z-10 transition-opacity duration-300 ${
                    isCurrent ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                />
              );
            })}
          </div>
          {/* Bottom Ellipse Shadow */}
          <div className="w-[85%] h-3 bg-black/15 rounded-full blur-[6px] mt-[-8px] z-0" />
        </div>
      </div>

      {/* ──── Right Side: Floating White Form Card ──── */}
      <div className="w-full lg:w-[620px] lg:min-h-[580px] rounded-[28px] sm:rounded-[36px] bg-white shadow-[16px_20px_50px_rgba(0,0,0,0.18)] p-6 sm:p-8 lg:p-10 relative flex flex-col justify-between z-20 transition-all duration-300">
        {/* Top Header Row with Back Button & Role Switcher */}
        <div className="flex items-center justify-between gap-4 mb-3">


          {/* Role Switcher Pill Tabs */}
          <div className="flex items-center bg-gray-100/80 p-1 rounded-full text-xs font-semibold">
            <button
              type="button"
              onClick={() => handleRoleChange("student")}
              className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                activeRole === "student"
                  ? "bg-[#4B9C93] text-white shadow-xs font-bold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Student
            </button>
            <button
              type="button"
              onClick={() => handleRoleChange("company")}
              className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                activeRole === "company"
                  ? "bg-[#4B9C93] text-white shadow-xs font-bold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Company
            </button>
            <button
              type="button"
              onClick={() => handleRoleChange("admin")}
              className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                activeRole === "admin"
                  ? "bg-[#4B9C93] text-white shadow-xs font-bold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Admin
            </button>
          </div>
        </div>

        {/* Card Title & Subtitle */}
        <div className="text-center mb-4">
          <h2 className="text-3xl sm:text-[32px] font-bold text-gray-900">
            Log In
          </h2>
          <p className="text-sm sm:text-base text-[#4A5565]/80 font-medium mt-1">
            Welcome back to ShowMySkills
          </p>
        </div>



        {/* Form Inputs Grid */}
        <form onSubmit={handleLogin} className="space-y-4">

          {/* Field 2: Email */}
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[#1F2937]">
              {config.emailLabel}
            </label>
            <div className="flex items-center h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
              <svg className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14.6672 4.66704L8.67268 8.48465C8.46926 8.60278 8.23821 8.66501 8.00296 8.66501C7.76772 8.66501 7.53666 8.60278 7.33324 8.48465L1.33276 4.66704M14.6672 4.66704V4.00044C14.6672 3.26413 14.0702 2.66724 13.3337 2.66724H2.6662C1.92977 2.66724 1.33276 3.26413 1.33276 4.00044V4.66704M14.6672 4.66704V11.9996C14.6672 12.7359 14.0702 13.3328 13.3337 13.3328H2.6662C1.92977 13.3328 1.33276 12.7359 1.33276 11.9996V4.66704" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input
                ref={emailInputRef}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={config.emailPlaceholder}
                className="w-full bg-transparent pl-2.5 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
              />
            </div>
          </div>

          {/* Field 3: Password */}
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[#1F2937]">
              Password
            </label>
            <div className="flex items-center h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
              <svg className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M4.66667 7.33324V4.66636C4.66667 3.78224 5.01786 2.93432 5.64298 2.30915C6.2681 1.68398 7.11595 1.33276 8 1.33276C8.88406 1.33276 9.7319 1.68398 10.357 2.30915C10.9821 2.93432 11.3333 3.78224 11.3333 4.66636V7.33324M4.66667 7.33324H3.33333C2.59695 7.33324 2 7.93025 2 8.66668V13.3337C2 14.0702 2.59695 14.6672 3.33333 14.6672H12.6667C13.403 14.6672 14 14.0702 14 13.3337V8.66668C14 7.93025 13.403 7.33324 12.6667 7.33324H11.3333M4.66667 7.33324H11.3333" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input
                ref={passwordInputRef}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-transparent pl-2.5 pr-2 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
                className="p-1 rounded-md text-[#4A5565] hover:text-[#1F2937] focus:outline-none focus:ring-1 focus:ring-[#4B9C93] shrink-0 transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {/* Forgot Password Link */}
            <div className="flex justify-end pt-1">
              <Link
                href="/forgot-password"
                className="text-xs sm:text-sm font-medium text-[#A10C00] hover:underline cursor-pointer"
              >
                Forgot Password?
              </Link>
            </div>
          </div>

          {challengeId && (
            <div className="space-y-2">
              <label htmlFor="login-two-factor" className="block text-xs font-semibold">Code sent to your verified email</label>
              <input id="login-two-factor" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
                value={factorCode} onChange={(event) => setFactorCode(event.target.value)}
                className="w-full h-[46px] rounded-xl border border-gray-200 px-4" />
              <button type="button" className="text-xs text-teal-700 underline" onClick={() => { setChallengeId(null); setFactorCode(""); setError(""); }}>
                Request a new code
              </button>
            </div>
          )}
          {error && <p className="text-xs text-red-500 font-medium">{error}</p>}

          {/* Submit Log In Button */}
          <div className="pt-2">
            <button
              type={isHydrated ? "submit" : "button"}
              disabled={loading || !isHydrated}
              id="login-submit-btn"
              className="w-full h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer flex items-center justify-center disabled:opacity-70"
            >
              {loading ? "Logging In..." : challengeId ? "Verify and log in" : "Log In"}
            </button>
          </div>
        </form>

        {/* Google SSO Button — Enabled for Student and Company, smoothly collapsed for Admin */}
        <div
          aria-hidden={!["student", "company"].includes(activeRole)}
          className={`transition-all duration-300 overflow-hidden ${
            ["student", "company"].includes(activeRole)
              ? "max-h-[120px] opacity-100"
              : "max-h-0 opacity-0 pointer-events-none"
          }`}
        >
          {/* Divider */}
          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#D1D5DC]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-[#6A7282] font-normal">
                Or continue with
              </span>
            </div>
          </div>

          {/* Google SSO Button */}
          {["student", "company"].includes(activeRole) && (
            <GoogleContinue role={activeRole} disabled={loading} onAuthenticated={(user) => router.push(getUserDashboardPath(user))} />
          )}
        </div>

        {/* Bottom Toggle Link to Signup */}
        <div className="text-center pt-4">
          <Link
            href={`/signup?role=${activeRole}`}
            className="text-sm text-[#009689] hover:underline"
          >
            <span className="font-medium text-[#009689]">Don’t have an account? </span>
            <span className="font-bold text-[#009689]">Sign Up</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="text-[#4B9C93] font-bold p-8">Loading...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}
