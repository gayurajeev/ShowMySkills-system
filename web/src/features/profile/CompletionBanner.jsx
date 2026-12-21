"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import {
  getCircularProgressMetrics,
  getCompletionBannerState,
  triggerCompletionAction,
  formatMissingFieldWithWeight,
} from "@/features/profile/profileUtils.mjs";

/**
 * CompletionBanner — Profile-completion card with an accessible animated
 * circular progress chart, "Complete your profile →", and "Verify profile" entry.
 */
export default function CompletionBanner({
  percentage,
  missingFields = [],
  onComplete,
  verificationStatus = "not_submitted",
  isIdentityVerified = false,
}) {
  const { percentage: safePercentage, visible } = getCompletionBannerState(percentage, missingFields);
  const [displayPercentage, setDisplayPercentage] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPrefersReducedMotion(reduced);

    if (reduced) {
      setDisplayPercentage(safePercentage);
      return undefined;
    }

    let frameId = null;
    const durationMs = 700;
    const startTime = typeof performance !== "undefined" ? performance.now() : Date.now();

    const step = (now) => {
      const elapsed = Math.max(0, (now || Date.now()) - startTime);
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayPercentage(Math.round(eased * safePercentage));
      if (progress < 1) {
        frameId = window.requestAnimationFrame(step);
      }
    };

    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      frameId = window.requestAnimationFrame(step);
    } else {
      setDisplayPercentage(safePercentage);
    }

    return () => {
      if (frameId !== null && typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [safePercentage]);

  const ring = getCircularProgressMetrics(displayPercentage, 34);
  const handleComplete = () => triggerCompletionAction(onComplete);
  const showVerifyAction = !isIdentityVerified;

  return (
    <section
      id="profile-completion-banner"
      data-testid="profile-completion-banner"
      hidden={!visible}
      aria-hidden={!visible}
      className={`${visible ? "flex" : "hidden"} flex-col sm:flex-row sm:items-center justify-between bg-white rounded-2xl border border-gray-100 shadow-sm px-6 py-5 gap-4`}
    >
      <div className="flex items-center gap-4 min-w-0">
        {/* Circular Progress Chart */}
        <div
          role="progressbar"
          aria-label="Profile completion percentage"
          aria-valuenow={safePercentage}
          aria-valuemin={0}
          aria-valuemax={100}
          data-testid="profile-completion-ring"
          className="relative w-20 h-20 shrink-0 flex items-center justify-center"
        >
          <svg
            viewBox="0 0 84 84"
            className="w-20 h-20 -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="42"
              cy="42"
              r={ring.radius}
              fill="none"
              stroke="#E5E7EB"
              strokeWidth="7"
            />
            <circle
              cx="42"
              cy="42"
              r={ring.radius}
              fill="none"
              stroke="#4B9C93"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={ring.circumference}
              strokeDashoffset={ring.strokeDashoffset}
              className={prefersReducedMotion ? "transition-none" : "motion-reduce:transition-none"}
              style={{
                transition: prefersReducedMotion ? "none" : "stroke-dashoffset 150ms linear",
              }}
            />
          </svg>
          <span
            data-testid="profile-completion-percent-text"
            className="absolute text-sm font-extrabold text-gray-900 tabular-nums"
          >
            {displayPercentage}%
          </span>
        </div>

        <div className="min-w-0 space-y-1">
          <p className="text-sm font-bold text-gray-900">
            {safePercentage}% Profile Complete
          </p>
          {visible && missingFields.length > 0 && (
            <>
              <p className="text-xs text-gray-500">
                Missing: {missingFields.join(", ")}
              </p>
              <p className="text-[11px] font-medium text-amber-700">
                Complete for 100%: {missingFields.map((f) => formatMissingFieldWithWeight(f)).join(", ")}
              </p>
              {missingFields.includes("Profile photo") && (
                <p className="text-[11px] font-semibold text-[#0F5A51]">
                  Please upload a clear human profile picture (+15%) to reach 100%.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3 shrink-0">
        {showVerifyAction && (
          <Link
            href="/verification"
            id="verify-profile-link"
            data-testid="verify-profile-link"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 px-3.5 py-1.5 text-xs font-bold text-[#0D9488] hover:bg-[#d2f2ea] whitespace-nowrap transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {verificationStatus === "pending"
                ? "Verification pending"
                : verificationStatus === "on_hold"
                ? "Verify profile (On Hold)"
                : verificationStatus === "rejected"
                ? "Verify profile (Resubmit)"
                : "Verify profile"}
            </span>
          </Link>
        )}
        {visible && (
          <button
            type="button"
            onClick={handleComplete}
            className="text-sm font-semibold text-[#4B9C93] hover:text-[#3d867e] whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer"
          >
            Complete your profile
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </section>
  );
}
