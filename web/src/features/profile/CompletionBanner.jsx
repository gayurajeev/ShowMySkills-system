"use client";

import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import {
  getCompletionBannerState,
  triggerCompletionAction,
} from "@/features/profile/profileUtils.mjs";

/**
 * CompletionBanner — Horizontal profile-completion progress bar
 * with teal fill, "Complete your profile →", and "Verify profile" entry.
 */
export default function CompletionBanner({
  percentage,
  missingFields = [],
  onComplete,
  verificationStatus = "not_submitted",
  isIdentityVerified = false,
}) {
  const { percentage: safePercentage, visible } = getCompletionBannerState(percentage, missingFields);
  const handleComplete = () => triggerCompletionAction(onComplete);
  const showVerifyAction = !isIdentityVerified;

  return (
    <section
      id="profile-completion-banner"
      data-testid="profile-completion-banner"
      hidden={!visible}
      aria-hidden={!visible}
      className={`${visible ? "flex" : "hidden"} flex-col bg-white rounded-2xl border border-gray-100 shadow-sm px-6 py-4 gap-3`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full">
        {/* Label */}
        <span className="text-sm font-bold text-gray-900 whitespace-nowrap">
          {safePercentage}% Profile Complete
        </span>

        {/* Progress Track */}
        <div className="flex-1 w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#4B9C93] rounded-full transition-all duration-700 ease-out"
            style={{ width: `${safePercentage}%` }}
          />
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3">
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
      </div>
      {visible && missingFields.length > 0 && (
        <p className="w-full text-xs text-gray-500">
          Missing: {missingFields.join(", ")}
        </p>
      )}
    </section>
  );
}
