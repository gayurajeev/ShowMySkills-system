"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { RoleApplication } from "@/features/auth/PortalAccess";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { authService } from "@/services/apiClient";
import { getEmailVerificationPath } from "@/features/auth/authFlowUtils.mjs";
import GoogleContinue from "@/features/auth/GoogleContinue";

const signupRoleConfigs = {
  student: {
    title: "Student Sign up",
    tagline: "Create your account and start your\nskills with showmyskills",
    nameLabel: "Full Name",
    namePlaceholder: "e.g. Tara Joshi",
    emailLabel: "Email Address",
    emailPlaceholder: "name@xyphx.com",
    hasWebsite: false,
    dashboardRoute: "/student/internships",
  },
  company: {
    title: "Company Sign up",
    tagline: "Select the candidates as per your\nrequirements with showmyskills",
    nameLabel: "Company Name",
    namePlaceholder: "e.g. XyphX",
    emailLabel: "Office Email Address",
    emailPlaceholder: "company@xyphx.com",
    hasWebsite: false,
    dashboardRoute: "/company/dashboard",
  },
  admin: {
    title: "Admin Access Application",
    tagline: "Apply for administrator privileges. Applications are reviewed by existing ShowMySkills administrators.",
  },
  ambassador: {
    title: "Campus Ambassador Access Application",
    tagline: "Become a Campus Ambassador and represent ShowMySkills in your college community.",
  },
};

const COUNTRY_CODES = [
  { code: "+91", label: "+91 (India)" },
  { code: "+1", label: "+1 (US/Canada)" },
  { code: "+44", label: "+44 (UK)" },
  { code: "+61", label: "+61 (Australia)" },
  { code: "+65", label: "+65 (Singapore)" },
  { code: "+971", label: "+971 (UAE)" },
  { code: "+49", label: "+49 (Germany)" },
  { code: "+33", label: "+33 (France)" },
  { code: "+81", label: "+81 (Japan)" },
  { code: "+86", label: "+86 (China)" },
  { code: "+966", label: "+966 (Saudi Arabia)" },
  { code: "+60", label: "+60 (Malaysia)" },
  { code: "+62", label: "+62 (Indonesia)" },
  { code: "+92", label: "+92 (Pakistan)" },
  { code: "+880", label: "+880 (Bangladesh)" },
  { code: "+977", label: "+977 (Nepal)" },
  { code: "+94", label: "+94 (Sri Lanka)" },
];

/**
 * Six separate single-digit OTP boxes component.
 * Supports:
 * - Typing single digit & auto-focusing next box
 * - Backspace clearing & moving to previous box
 * - Arrow key navigation (ArrowLeft, ArrowRight)
 * - Pasting 6 digits across all boxes
 * - Numeric keypad on mobile devices
 */
function OtpBoxes({ value = "", onChange, disabled = false, idPrefix = "otp" }) {
  const inputsRef = useRef([]);

  // Extract up to 6 characters
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  const handleChange = (index, e) => {
    if (disabled) return;
    const inputVal = e.target.value;
    const char = inputVal.slice(-1);

    if (!/^\d*$/.test(char)) return; // Allow only digits

    const newDigits = [...digits];
    newDigits[index] = char;
    const combined = newDigits.join("");
    onChange(combined);

    if (char && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (disabled) return;

    if (e.key === "Backspace") {
      e.preventDefault();
      const newDigits = [...digits];
      if (newDigits[index]) {
        newDigits[index] = "";
        onChange(newDigits.join(""));
      } else if (index > 0) {
        newDigits[index - 1] = "";
        onChange(newDigits.join(""));
        inputsRef.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (index > 0) inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (index < 5) inputsRef.current[index + 1]?.focus();
    } else if (e.key === "Delete") {
      e.preventDefault();
      const newDigits = [...digits];
      newDigits[index] = "";
      onChange(newDigits.join(""));
    }
  };

  const handlePaste = (e) => {
    if (disabled) return;
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (!pasted) return;

    onChange(pasted);
    const targetIdx = Math.min(pasted.length, 5);
    inputsRef.current[targetIdx]?.focus();
  };

  return (
    <div
      className="flex items-center justify-between gap-1.5 sm:gap-2.5 w-full max-w-sm"
      onPaste={handlePaste}
    >
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <input
          key={idx}
          ref={(el) => (inputsRef.current[idx] = el)}
          id={`${idPrefix}-${idx}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={1}
          disabled={disabled}
          value={digits[idx] || ""}
          onChange={(e) => handleChange(idx, e)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          className="w-10 h-11 sm:w-11 sm:h-12 text-center text-lg sm:text-xl font-bold rounded-xl border border-[#DADADA] bg-[#F9FAFB] text-gray-900 focus:outline-none focus:border-[#4B9C93] focus:bg-white focus:ring-2 focus:ring-[#4B9C93]/20 disabled:bg-gray-100 disabled:text-gray-400 transition-all shadow-2xs"
          autoComplete="one-time-code"
        />
      ))}
    </div>
  );
}

function SignupFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRole = searchParams.get("role") || "student";
  const [activeRole, setActiveRole] = useState(
    Object.hasOwn(signupRoleConfigs, initialRole) ? initialRole : "student"
  );

  // Standard Student / Company Form State
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Student Specific Form State
  const [studentCollege, setStudentCollege] = useState("");
  const [studentGraduationYear, setStudentGraduationYear] = useState("");
  const [studentCollegeId, setStudentCollegeId] = useState("");
  const [studentCollegeIdFile, setStudentCollegeIdFile] = useState(null);
  const [studentCollegeIdPreview, setStudentCollegeIdPreview] = useState(null);
  const [studentFileError, setStudentFileError] = useState("");
  const [studentCountryCode, setStudentCountryCode] = useState("+91");
  const [studentPhone, setStudentPhone] = useState("");

  // Student Email Verification State
  const [studentOtp, setStudentOtp] = useState("");
  const [studentOtpSent, setStudentOtpSent] = useState(false);
  const [studentOtpSending, setStudentOtpSending] = useState(false);
  const [studentOtpCountdown, setStudentOtpCountdown] = useState(0);
  const [studentOtpVerifying, setStudentOtpVerifying] = useState(false);
  const [studentEmailVerified, setStudentEmailVerified] = useState(false);
  const [studentVerificationToken, setStudentVerificationToken] = useState("");
  const [studentOtpMsg, setStudentOtpMsg] = useState("");
  const [studentOtpError, setStudentOtpError] = useState("");

  const studentFileInputRef = useRef(null);

  // Cooldown timers
  useEffect(() => {
    if (studentOtpCountdown <= 0) return;
    const timer = setInterval(() => {
      setStudentOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [studentOtpCountdown]);

  const config = signupRoleConfigs[activeRole];

  // Student Flow Handlers
  const handleStudentEmailChange = (val) => {
    setEmail(val);
    if (studentEmailVerified || studentOtpSent) {
      setStudentEmailVerified(false);
      setStudentOtpSent(false);
      setStudentVerificationToken("");
      setStudentOtpMsg("");
      setStudentOtpError("");
      setStudentOtp("");
    }
  };

  const handleSendStudentOtp = async () => {
    setStudentOtpError("");
    setStudentOtpMsg("");

    const emailTrimmed = email.trim();
    if (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setStudentOtpError("Please enter a valid email address first.");
      return;
    }

    setStudentOtpSending(true);
    try {
      const res = await authService.sendSignupOtp(emailTrimmed.toLowerCase());
      setStudentOtpSent(true);
      setStudentOtpCountdown(60);
      setStudentOtpMsg(res?.message || "Verification code sent to your email.");
    } catch (err) {
      setStudentOtpError(
        err.message || "Failed to send verification code. Please try again."
      );
    } finally {
      setStudentOtpSending(false);
    }
  };

  const handleVerifyStudentOtp = async () => {
    setStudentOtpError("");
    setStudentOtpMsg("");

    const cleanOtp = studentOtp.trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      setStudentOtpError("Please enter the 6-digit verification code.");
      return;
    }

    setStudentOtpVerifying(true);
    try {
      const res = await authService.verifySignupOtp(
        email.trim().toLowerCase(),
        cleanOtp
      );
      setStudentEmailVerified(true);
      setStudentVerificationToken(res.verificationToken || "verified");
      setStudentOtpMsg("Email verified successfully!");
    } catch (err) {
      setStudentOtpError(
        err.message || "Invalid or expired verification code."
      );
    } finally {
      setStudentOtpVerifying(false);
    }
  };

  const handleStudentCollegeIdSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "application/pdf"];
    if (!allowedTypes.includes(file.type)) {
      setStudentFileError("Only JPG, PNG, and PDF files are allowed.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setStudentFileError("File size must be less than 5MB.");
      return;
    }

    setStudentFileError("");
    setStudentCollegeIdFile(file);

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        setStudentCollegeIdPreview(uploadEvent.target.result);
      };
      reader.readAsDataURL(file);
    } else {
      setStudentCollegeIdPreview(null);
    }
  };

  const handleRemoveStudentCollegeId = () => {
    setStudentCollegeIdFile(null);
    setStudentCollegeIdPreview(null);
    setStudentFileError("");
    if (studentFileInputRef.current) {
      studentFileInputRef.current.value = "";
    }
  };

  // Standard Student / Company Signup Handler
  const handleSignup = async (e) => {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long");
      return;
    }

    if (activeRole === "student") {
      if (!studentEmailVerified) {
        setError("Please verify your email address before creating your account.");
        return;
      }

      setLoading(true);
      try {
        const formData = new FormData();
        formData.append("name", fullName.trim());
        formData.append("email", email.trim().toLowerCase());
        formData.append("password", password);
        formData.append("role", "student");
        if (studentVerificationToken) {
          formData.append("verificationToken", studentVerificationToken);
        }

        const res = await authService.register(formData);
        const token = res?.data?.accessToken || res?.data?.token || res?.token;
        if (token) {
          localStorage.setItem("showmyskills_token", token);
          localStorage.setItem(
            "showmyskills_user",
            JSON.stringify(res.data?.user || res.data || res.user || { name: fullName, email, role: "student" })
          );
        }
        setTimeout(() => {
          setLoading(false);
          router.push(config.dashboardRoute);
        }, 400);
      } catch (err) {
        setLoading(false);
        setError(err.message || "Failed to create account. Please try again.");
      }
      return;
    }

    setLoading(true);
    try {
      await authService.register({
        name: fullName,
        email,
        phone,
        website,
        password,
        role: activeRole,
      });
      setTimeout(() => {
        setLoading(false);
        router.push(getEmailVerificationPath(email));
      }, 400);
    } catch (err) {
      setLoading(false);
      setError(err.message || "Failed to create account. Please try again.");
    }
  };


  return (
    <div className="w-full max-w-[1240px] bg-[#4B9C93] relative flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-12">
      {/* ──── Left Side: Branding ──── */}
      <div className="w-full lg:w-[440px] flex flex-col justify-center z-10 py-2">
        <div>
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

          <div className="mb-4">
            <h1 className="text-white font-bold text-2xl sm:text-3xl lg:text-[28px] leading-tight mb-2">
              {config.title}
            </h1>
            <p className="text-white/95 font-medium text-sm sm:text-base lg:text-[17px] leading-relaxed whitespace-pre-line">
              {config.tagline}
            </p>
          </div>
        </div>
      </div>

      {/* ──── Right Side: Floating White Card ──── */}
      <div className="w-full lg:w-[640px] min-h-[620px] sm:min-h-[660px] rounded-[28px] sm:rounded-[36px] bg-white shadow-[16px_20px_50px_rgba(0,0,0,0.18)] p-6 sm:p-8 lg:p-10 relative flex flex-col justify-between z-20">
        {/* Top Header Row with Role Switcher */}
        <div className="flex items-center justify-between gap-4 mb-2">
          {/* Role Switcher Pill Tabs */}
          <div className="flex flex-wrap items-center gap-1 bg-gray-100/80 p-1 rounded-2xl sm:rounded-full text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setActiveRole("student");
              }}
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
              onClick={() => {
                setActiveRole("company");
              }}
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
              onClick={() => {
                setActiveRole("ambassador");
              }}
              className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                activeRole === "ambassador"
                  ? "bg-[#4B9C93] text-white shadow-xs font-bold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Ambassador
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveRole("admin");
              }}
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

        {["admin","ambassador"].includes(activeRole) ? (
          <div className="flex-1 flex flex-col justify-center">
            <RoleApplication key={activeRole} role={activeRole} />
          </div>
        ) : (
          /* ======================================================== */
          /*         PRESERVED STUDENT & COMPANY SIGNUP FLOW          */
          /* ======================================================== */
          <div>
            {/* Card Title & Subtitle */}
            <div className="text-center mb-4">
              <h2 className="text-3xl sm:text-[32px] font-bold text-gray-900">
                Sign up
              </h2>
              <p className="text-sm sm:text-base text-[#4A5565]/80 font-medium mt-0.5">
                Create your account
              </p>
            </div>

            {/* Form Inputs Grid */}
            <form onSubmit={handleSignup} className="space-y-3.5">
              {activeRole === "student" ? (
                <>
                  {/* Student Field 1: Name */}
                  <div className="space-y-1">
                    <label htmlFor="student-name-input" className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                      Full Name *
                    </label>
                    <div className="flex items-center h-[42px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                      <svg
                        className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden="true"
                      >
                        <path
                          d="M12.6672 14V12.6667C12.6672 11.9594 12.3862 11.2811 11.886 10.781C11.3859 10.281 10.7075 10 10.0002 10H5.99974C5.29241 10 4.61406 10.281 4.1139 10.781C3.61375 11.2811 3.33276 11.9594 3.33276 12.6667V14M10.6669 4.66667C10.6669 6.13943 9.47289 7.33333 7.99996 7.33333C6.52704 7.33333 5.33299 6.13943 5.33299 4.66667C5.33299 3.19391 6.52704 2 7.99996 2C9.47289 2 10.6669 3.19391 10.6669 4.66667Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <input
                        type="text"
                        required
                        id="student-name-input"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Tara Joshi"
                        className="w-full bg-transparent pl-2.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Student Field 2: Email & Send OTP */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label htmlFor="student-email-input" className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                        Email Address *
                      </label>
                      {studentEmailVerified && (
                        <span id="student-email-verified-badge" className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          ✓ Email Verified
                        </span>
                      )}
                    </div>
                    <div className="flex items-center h-[42px] px-2.5 sm:px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all gap-2">
                      <svg
                        className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden="true"
                      >
                        <path
                          d="M14.6672 4.66704L8.67268 8.48465C8.46926 8.60278 8.23821 8.66501 8.00296 8.66501C7.76772 8.66501 7.53666 8.60278 7.33324 8.48465L1.33276 4.66704M14.6672 4.66704V4.00044C14.6672 3.26413 14.0702 2.66724 13.3337 2.66724H2.6662C1.92977 2.66724 1.33276 3.26413 1.33276 4.00044V4.66704M14.6672 4.66704V11.9996C14.6672 12.7359 14.0702 13.3328 13.3337 13.3328H2.6662C1.92977 13.3328 1.33276 12.7359 1.33276 11.9996V4.66704"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <input
                        type="email"
                        required
                        id="student-email-input"
                        value={email}
                        onChange={(e) => handleStudentEmailChange(e.target.value)}
                        placeholder="name@xyphx.com"
                        className="flex-1 bg-transparent text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none min-w-0"
                      />
                      {!studentEmailVerified && (
                        <button
                          type="button"
                          onClick={handleSendStudentOtp}
                          disabled={studentOtpSending || studentOtpCountdown > 0 || !email.trim()}
                          id="student-send-otp-btn"
                          className="h-[30px] px-2.5 sm:px-3 rounded-md bg-[#009689] hover:bg-[#007e73] active:scale-[0.98] text-white text-[11px] sm:text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 transition-all"
                        >
                          {studentOtpSending
                            ? "Sending..."
                            : studentOtpCountdown > 0
                            ? `Resend (${studentOtpCountdown}s)`
                            : studentOtpSent
                            ? "Resend OTP"
                            : "Send OTP"}
                        </button>
                      )}
                    </div>
                    {studentOtpMsg && (
                      <p className="text-[11px] sm:text-xs text-emerald-600 font-medium">
                        {studentOtpMsg}
                      </p>
                    )}
                    {studentOtpError && (
                      <p className="text-[11px] sm:text-xs text-red-500 font-medium">
                        {studentOtpError}
                      </p>
                    )}
                  </div>

                  {/* Student OTP Verification Input Box */}
                  {studentOtpSent && !studentEmailVerified && (
                    <div className="bg-[#F4F9F8] border border-[#CDE5E1] p-3 rounded-xl space-y-2 transition-all">
                      <div className="flex items-center justify-between">
                        <label htmlFor="student-otp-input" className="block text-xs font-semibold text-[#1F2937]">
                          Enter 6-Digit Verification Code *
                        </label>
                        <span className="text-[11px] text-[#4A5565]">
                          OTP valid for 10m
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          pattern="[0-9]*"
                          inputMode="numeric"
                          value={studentOtp}
                          onChange={(e) =>
                            setStudentOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                          }
                          placeholder="••••••"
                          id="student-otp-input"
                          className="h-[40px] px-3 rounded-lg border border-[#DADADA] bg-white text-center font-mono font-bold text-base tracking-widest text-[#1F2937] focus:outline-none focus:border-[#4B9C93] flex-1"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyStudentOtp}
                          disabled={studentOtpVerifying || studentOtp.trim().length !== 6}
                          id="student-verify-otp-btn"
                          className="h-[40px] px-4 rounded-lg bg-[#009689] hover:bg-[#007e73] active:scale-[0.98] text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 transition-all"
                        >
                          {studentOtpVerifying ? "Verifying..." : "Verify Code"}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Field 1: Name */}
                  <div className="space-y-1">
                    <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                      {config.nameLabel}
                    </label>
                    <div className="flex items-center h-[42px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                      <svg
                        className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M12.6672 14V12.6667C12.6672 11.9594 12.3862 11.2811 11.886 10.781C11.3859 10.281 10.7075 10 10.0002 10H5.99974C5.29241 10 4.61406 10.281 4.1139 10.781C3.61375 11.2811 3.33276 11.9594 3.33276 12.6667V14M10.6669 4.66667C10.6669 6.13943 9.47289 7.33333 7.99996 7.33333C6.52704 7.33333 5.33299 6.13943 5.33299 4.66667C5.33299 3.19391 6.52704 2 7.99996 2C9.47289 2 10.6669 3.19391 10.6669 4.66667Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={config.namePlaceholder}
                        className="w-full bg-transparent pl-2.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Field 2: Email */}
                  <div className="space-y-1">
                    <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                      {config.emailLabel}
                    </label>
                    <div className="flex items-center h-[42px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                      <svg
                        className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M14.6672 4.66704L8.67268 8.48465C8.46926 8.60278 8.23821 8.66501 8.00296 8.66501C7.76772 8.66501 7.53666 8.60278 7.33324 8.48465L1.33276 4.66704M14.6672 4.66704V4.00044C14.6672 3.26413 14.0702 2.66724 13.3337 2.66724H2.6662C1.92977 2.66724 1.33276 3.26413 1.33276 4.00044V4.66704M14.6672 4.66704V11.9996C14.6672 12.7359 14.0702 13.3328 13.3337 13.3328H2.6662C1.92977 13.3328 1.33276 12.7359 1.33276 11.9996V4.66704"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={config.emailPlaceholder}
                        className="w-full bg-transparent pl-2.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Field 3: Phone Number (not shown for company signup) */}
                  {activeRole !== "company" && (
                    <div className="space-y-1">
                      <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                        Phone Number
                      </label>
                      <div className="flex items-center h-[42px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                        <svg
                          className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80"
                          viewBox="0 0 16 16"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path
                            d="M9.2214 11.0458C9.35909 11.109 9.51422 11.1235 9.66122 11.0867C9.80823 11.05 9.93834 10.9643 10.0301 10.8438L10.2668 10.5337C10.391 10.3681 10.5521 10.2337 10.7372 10.1411C10.9224 10.0486 11.1266 10.0004 11.3336 10.0004H13.3337C13.6874 10.0004 14.0265 10.1409 14.2766 10.3909C14.5267 10.641 14.6672 10.9802 14.6672 11.3338V13.334C14.6672 13.6876 14.5267 14.0268 14.2766 14.2769C14.0265 14.5269 13.6874 14.6674 13.3337 14.6674C10.1509 14.6674 7.09838 13.403 4.84776 11.1524C2.59715 8.90179 1.33276 5.8493 1.33276 2.66645C1.33276 2.3128 1.47325 1.97363 1.72332 1.72356C1.97339 1.47349 2.31255 1.33301 2.6662 1.33301H4.66636C5.02001 1.33301 5.35918 1.47349 5.60925 1.72356C5.85932 1.97363 5.9998 2.3128 5.9998 2.66645V4.66661C5.9998 4.87362 5.95161 5.07779 5.85903 5.26294C5.76645 5.4481 5.63204 5.60915 5.46643 5.73336L5.1544 5.96738C5.032 6.06084 4.94573 6.19379 4.91024 6.34364C4.87476 6.4935 4.89224 6.65102 4.95972 6.78944C5.87091 8.64017 7.36953 10.1369 9.2214 11.0458Z"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                        </svg>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="w-full bg-transparent pl-2.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {config.hasWebsite && (
                    <div className="space-y-1">
                      <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                        Website Link
                      </label>
                      <div className="flex items-center h-[42px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                        <input
                          type="url"
                          value={website}
                          onChange={(e) => setWebsite(e.target.value)}
                          placeholder={config.websitePlaceholder}
                          className="w-full bg-transparent pl-2.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

            

              {/* Password & Confirm Password Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                    Password
                  </label>
                  <div className="flex items-center h-[42px] px-3 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                    <svg
                      className="w-3.5 h-3.5 text-[#4A5565] shrink-0 opacity-80"
                      viewBox="0 0 16 16"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M4.66667 7.33324V4.66636C4.66667 3.78224 5.01786 2.93432 5.64298 2.30915C6.2681 1.68398 7.11595 1.33276 8 1.33276C8.88406 1.33276 9.7319 1.68398 10.357 2.30915C10.9821 2.93432 11.3333 3.78224 11.3333 4.66636V7.33324M4.66667 7.33324H3.33333C2.59695 7.33324 2 7.93025 2 8.66668V13.3337C2 14.0702 2.59695 14.6672 3.33333 14.6672H12.6667C13.403 14.6672 14 14.0702 14 13.3337V8.66668C14 7.93025 13.403 7.33324 12.6667 7.33324H11.3333M4.66667 7.33324H11.3333"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-transparent pl-2 pr-1.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      title={showPassword ? "Hide password" : "Show password"}
                      className="p-1 rounded text-[#4A5565] hover:text-[#1F2937] focus:outline-none focus:ring-1 focus:ring-[#4B9C93] shrink-0 transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
                    Confirm Password
                  </label>
                  <div className="flex items-center h-[42px] px-3 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                    <svg
                      className="w-3.5 h-3.5 text-[#4A5565] shrink-0 opacity-80"
                      viewBox="0 0 16 16"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M4.66667 7.33324V4.66636C4.66667 3.78224 5.01786 2.93432 5.64298 2.30915C6.2681 1.68398 7.11595 1.33276 8 1.33276C8.88406 1.33276 9.7319 1.68398 10.357 2.30915C10.9821 2.93432 11.3333 3.78224 11.3333 4.66636V7.33324M4.66667 7.33324H3.33333C2.59695 7.33324 2 7.93025 2 8.66668V13.3337C2 14.0702 2.59695 14.6672 3.33333 14.6672H12.6667C13.403 14.6672 14 14.0702 14 13.3337V8.66668C14 7.93025 13.403 7.33324 12.6667 7.33324H11.3333M4.66667 7.33324H11.3333"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-transparent pl-2 pr-1.5 text-xs sm:text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      title={showConfirmPassword ? "Hide password" : "Show password"}
                      className="p-1 rounded text-[#4A5565] hover:text-[#1F2937] focus:outline-none focus:ring-1 focus:ring-[#4B9C93] shrink-0 transition-colors cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {error && <p className="text-xs text-red-500 font-medium">{error}</p>}

              {/* Submit Sign Up Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  id="signup-submit-btn"
                  className="w-full h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer flex items-center justify-center disabled:opacity-70"
                >
                  {loading ? "Creating Account..." : "Sign Up"}
                </button>
                {activeRole === "student" && !studentEmailVerified && (
                  <p className="text-[11px] text-amber-700 text-center mt-1.5 font-medium">
                    * Please verify your email with OTP before creating your account
                  </p>
                )}
              </div>
            </form>

            {/* Divider (Preserved for Student and Company only) */}
            <div className="relative my-3">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#D1D5DC]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-[#6A7282] font-normal">
                  Or continue with
                </span>
              </div>
            </div>

            {/* Google SSO Button (Preserved for Student and Company only) */}
              <GoogleContinue role={activeRole} disabled={loading} onAuthenticated={(user) => router.push(config.dashboardRoute)} />
          </div>
        )}

        {/* Bottom Toggle Link to Login */}
        <div className="text-center pt-3">
          <Link
            href={`/login?role=${activeRole}`}
            className="text-sm text-[#009689] hover:underline"
          >
            <span className="font-medium text-[#009689]">
              {["admin","ambassador"].includes(activeRole) ? "Already approved? " : "Already have an account? "}
            </span>
            <span className="font-bold text-[#009689]">Log in</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={<div className="text-[#4B9C93] font-bold p-8">Loading...</div>}
    >
      <SignupFormContent />
    </Suspense>
  );
}
