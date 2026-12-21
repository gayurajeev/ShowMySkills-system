"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Mail,
  Lock,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { authService, apiFetch } from "@/services/apiClient";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState(1); // 1: Email, 2: OTP, 3: New Password, 4: Done
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [resetToken,setResetToken] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get("email") || !params.get("token")) return;
    setEmail(params.get("email"));
    setResetToken(params.get("token"));
    setStep(3);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (!email) return;
    setError("");
    setLoading(true);
    try {
      setResetToken("");
      await authService.forgotPassword(email);
      setStep(2);
    } catch (err) {
      setError(err.message || "Failed to send reset code. Please check your email.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index, value) => {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      const next = [...otp];
      next[index] = "";
      setOtp(next);
      return;
    }
    const next = [...otp];
    next[index] = clean.slice(-1);
    setOtp(next);

    if (index < 5) {
      document.getElementById(`otp-${index + 1}`)?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      document.getElementById(`otp-${index - 1}`)?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] || "");
    setOtp(next);
    document.getElementById(`otp-${Math.min(pasted.length, 6) - 1}`)?.focus();
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const code = otp.join("");
    if (code.length < 6) {
      setError("Please enter the complete 6-digit verification code");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await apiFetch("/auth/verify-reset-otp","POST",{ email, otp:code });
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters long");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await authService.resetPassword(email, otp.join(""), newPassword, resetToken);
      setStep(4);
    } catch (err) {
      setError(err.message || "Failed to reset password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-[1240px] bg-[#4B9C93] relative flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-12">
      {/* ──── Left Side: Illustration Only (hidden on mobile, larger on laptop/desktop) ──── */}
      <div className="hidden lg:flex lg:w-[500px] xl:w-[560px] items-center justify-center z-10 py-2">
        <img
          src="/auth-illustration.png"
          alt="ShowMySkills portfolio and career growth illustration"
          className="w-full max-w-[520px] xl:max-w-[560px] h-auto max-h-[620px] object-contain"
        />
      </div>

      {/* ──── Right Side: Floating White Form Card ──── */}
      <div className="w-full lg:w-[620px] min-h-[590px] sm:min-h-[620px] rounded-[28px] sm:rounded-[36px] bg-white shadow-[16px_20px_50px_rgba(0,0,0,0.18)] p-6 sm:p-8 lg:p-10 relative flex flex-col z-20">
        {/* Step Indicator */}
        {step < 4 && (
          <div className="flex items-center justify-between mb-6">
            <span className="inline-flex items-center rounded-full bg-[#F4F9F8] border border-[#CDE5E1] px-3 py-1 text-xs font-semibold text-[#009689]">
              Step {step} of 3
            </span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3].map((s) => (
                <span
                  key={s}
                  className={`h-1.5 rounded-full transition-all ${
                    s <= step ? "w-6 bg-[#009689]" : "w-3 bg-gray-200"
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Card Title & Subtitle */}
        <div className="text-center mb-6">
          <h2 className="text-3xl sm:text-[32px] font-bold text-gray-900">
            {step === 1 && "Forgot Password"}
            {step === 2 && "Verify Email Code"}
            {step === 3 && "Set New Password"}
            {step === 4 && "Password Updated"}
          </h2>
          <p className="text-sm sm:text-base text-[#4A5565]/80 font-medium mt-1">
            {step === 1 && "Enter your registered email to receive a 6-digit recovery code."}
            {step === 2 && `We sent a 6-digit verification code to ${email}`}
            {step === 3 && "Choose a new password shared across all your ShowMySkills portals."}
            {step === 4 && "Your password has been updated successfully."}
          </p>
        </div>

        <div className="flex-1 flex flex-col justify-center">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Step 1: Email Form */}
          {step === 1 && (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#1F2937]">
                  Email Address
                </label>
                <div className="flex items-center h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                  <Mail className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" />
                  <input
                    type="email"
                    required
                    placeholder="name@xyphx.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-transparent pl-2.5 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {loading ? "Sending Code..." : "Send Verification Code"}
                </button>
              </div>
            </form>
          )}

          {/* Step 2: OTP Verification Form */}
          {step === 2 && (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div className="flex justify-center gap-1.5 sm:gap-3" onPaste={handleOtpPaste}>
                {otp.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-${idx}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    className="w-9 h-11 sm:w-12 sm:h-13 text-center font-mono text-base sm:text-lg font-bold rounded-lg border border-[#DADADA] bg-[#F9FAFB] text-[#1F2937] focus:border-[#4B9C93] focus:bg-white focus:outline-none transition-all"
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer flex items-center justify-center disabled:opacity-70"
              >
                {loading ? "Verifying..." : "Verify Code"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setOtp(["", "", "", "", "", ""]);
                  setError("");
                  setStep(1);
                }}
                className="w-full text-center text-xs font-semibold text-[#4A5565] hover:text-[#009689] cursor-pointer"
              >
                Use a different email address
              </button>
            </form>
          )}

          {/* Step 3: New Password Form */}
          {step === 3 && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#1F2937]">
                  New Password
                </label>
                <div className="flex items-center h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                  <Lock className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" />
                  <input
                    type={showNewPassword ? "text" : "password"}
                    required
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-transparent pl-2.5 pr-2 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                    className="p-1 rounded-md text-[#4A5565] hover:text-[#1F2937] shrink-0 transition-colors cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#1F2937]">
                  Confirm New Password
                </label>
                <div className="flex items-center h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
                  <Lock className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-transparent pl-2.5 pr-2 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    className="p-1 rounded-md text-[#4A5565] hover:text-[#1F2937] shrink-0 transition-colors cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer flex items-center justify-center disabled:opacity-70"
                >
                  {loading ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          )}

          {/* Step 4: Success State */}
          {step === 4 && (
            <div className="text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-[#E6F7F3] text-[#009689] flex items-center justify-center mx-auto border border-[#CDE5E1]">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <p className="text-sm text-[#4A5565] leading-relaxed max-w-sm mx-auto">
                Your password has been updated. You can now log in across your Student, Campus Ambassador, Admin, or Company portals.
              </p>

              <button
                type="button"
                onClick={() => router.push("/login")}
                className="w-full h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer"
              >
                Return to Log In
              </button>
            </div>
          )}
        </div>

        <div className="mt-auto pt-4 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#009689] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Log In</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
