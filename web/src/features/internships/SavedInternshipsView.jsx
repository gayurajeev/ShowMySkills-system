"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  CalendarDays,
  CheckCircle,
  MapPin,
  Monitor,
  ShieldAlert,
  Trash2,
  Wallet,
} from "lucide-react";
import CompanyLogo from "@/components/CompanyLogo";
import {
  formatApplicationEndDate,
  formatLocation,
  formatStipend,
  formatWorkMode,
  getCompanyProfileUrl,
  isInternshipDeadlinePassed,
  resolveEffectiveInternshipStatus,
} from "@/lib/internshipDeck";

/**
 * Shared Saved Internships content and unverified student access gate.
 */
export default function SavedInternshipsView({
  savedItems = [],
  totalSavedCount = savedItems.length,
  loading = false,
  isBlocked = false,
  isGraduationExpired = false,
  blockedMessage = "",
  hasSearchFilter = false,
  onUnsave,
  onDetailClick,
  onBrowseInternships,
  browseHref = "/student/internships",
}) {
  return (
    <div className="w-full max-w-[720px] flex flex-col gap-4 mb-8">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            Saved Internships
          </h2>
        </div>
        {!isBlocked && (
          <span
            data-testid="saved-internships-count"
            className="text-xs font-semibold bg-[#E6F7F3] text-[#4B9C93] px-3 py-1 rounded-full"
          >
            {savedItems.length} Saved
          </span>
        )}
      </div>

      {isBlocked ? (
        <div
          data-testid="saved-internships-verification-gate"
          role="region"
          aria-label="Saved internships verification required"
          className="bg-white rounded-3xl border border-amber-200 shadow-xs p-7 sm:p-10 text-center space-y-4"
        >
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 mx-auto flex items-center justify-center border border-amber-200">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-lg font-bold text-gray-900">
              {isGraduationExpired
                ? "Graduation Eligibility Expired"
                : "Verification Required to View Saved Internships"}
            </h3>
            <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
              {blockedMessage ||
                "Verify your student profile to save internships and view your saved list. You can still browse open internships while verification is incomplete or pending."}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <Link
              href="/verification"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F4C45] hover:bg-[#135D54] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors"
            >
              <span>Verify Profile</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            {typeof onBrowseInternships === "function" ? (
              <button
                type="button"
                onClick={onBrowseInternships}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-5 py-2.5 text-xs sm:text-sm font-semibold text-gray-700 transition-colors cursor-pointer"
              >
                Browse Internships
              </button>
            ) : (
              <Link
                href={browseHref}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-5 py-2.5 text-xs sm:text-sm font-semibold text-gray-700 transition-colors"
              >
                Browse Internships
              </Link>
            )}
          </div>
        </div>
      ) : loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-gray-500">
          <div className="w-8 h-8 border-4 border-[#4B9C93]/20 border-t-[#4B9C93] rounded-full animate-spin" />
          Loading your saved internships...
        </div>
      ) : savedItems.length > 0 ? (
        savedItems.map((item) => {
          const intern = item.internship;
          const isAccepted = item.decision === "accepted";
          const isClosed = resolveEffectiveInternshipStatus(intern) !== "active";
          const isExpired = isInternshipDeadlinePassed(intern);
          const endDateText = formatApplicationEndDate(intern.applicationDeadline);
          const detailHref = `/internships/details?id=${encodeURIComponent(intern._id)}`;
          const recruiter = intern.postedBy?._id || intern.postedBy;

          return (
            <motion.div
              key={intern._id}
              data-testid={`saved-internship-card-${intern._id}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative bg-white rounded-2xl p-5 border border-gray-200 shadow-sm hover:shadow-md transition-shadow flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="font-bold text-gray-900 text-base truncate">
                    <Link
                      href={detailHref}
                      onClick={onDetailClick}
                      className="hover:text-[#4B9C93] transition-colors after:absolute after:inset-0 after:rounded-2xl"
                    >
                      {intern.role || "Internship"}
                    </Link>
                  </h3>
                  {intern.isVerified && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#4B9C93] bg-[#E6F7F3] px-2 py-0.5 rounded-full">
                      <BadgeCheck className="w-3 h-3" />
                      Verified
                    </span>
                  )}
                </div>

                <Link
                  href={intern.companyProfileUrl || getCompanyProfileUrl(intern.company, intern.companyUsername)}
                  className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-[#4B9C93] hover:underline mb-2 w-fit transition-colors"
                >
                  <CompanyLogo
                    src={intern.companyLogo}
                    companyName={intern.company || "Company"}
                    companyUsername={intern.companyUsername}
                    className="w-6 h-6 rounded-md object-contain"
                    fallbackClassName="w-6 h-6 rounded-md bg-teal-50 text-[#2b8a78] grid place-items-center text-[10px]"
                  />
                  <span>{intern.company || "Company"}</span>
                </Link>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-500 mb-3">
                  <span className="inline-flex items-center gap-1">
                    <Monitor className="w-3.5 h-3.5 text-gray-400" />
                    {formatWorkMode(intern.mode)}
                  </span>
                  {formatLocation(intern.location, intern.mode) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-gray-400" />
                      {formatLocation(intern.location, intern.mode)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5 text-gray-400" />
                    {formatStipend(intern)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5 text-gray-400" />
                    {intern.duration || "N/A"}
                  </span>
                  {endDateText && (
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        isExpired ? "text-rose-600" : "text-gray-600"
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                      {isExpired ? `Ended ${endDateText}` : `Ends ${endDateText}`}
                    </span>
                  )}
                </div>

                {Array.isArray(intern.skills) && intern.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {intern.skills.slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="text-[10px] font-semibold text-[#4B9C93] bg-[#E6F7F3] px-2.5 py-0.5 rounded-full"
                      >
                        {skill}
                      </span>
                    ))}
                    {intern.skills.length > 4 && (
                      <span className="text-[10px] text-gray-400 self-center">
                        +{intern.skills.length - 4} more
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="relative flex flex-wrap items-center gap-2 self-end sm:self-center">
                {isAccepted && (
                  <span className="text-xs font-semibold text-[#4B9C93] bg-[#E6F7F3] px-3.5 py-2 rounded-full flex items-center gap-1.5 border border-[#4B9C93]/20">
                    <CheckCircle className="w-4 h-4" />
                    Accepted
                  </span>
                )}
                {isClosed ? (
                  <span className="px-4 py-2 bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold rounded-full">
                    Closed
                  </span>
                ) : (
                  <Link
                    href={`${detailHref}&apply=1`}
                    className="px-4 py-2 bg-[#4B9C93] text-white text-xs font-semibold rounded-full hover:bg-[#3d867e]"
                  >
                    Apply
                  </Link>
                )}
                {recruiter && (
                  <Link
                    href={`/student/chats?${new URLSearchParams({
                      user: recruiter,
                      name: intern.company || "Hiring Team",
                    })}`}
                    className="px-3 py-2 border border-gray-200 rounded-full text-xs font-semibold text-gray-600"
                  >
                    Chat with Company
                  </Link>
                )}
                {typeof onUnsave === "function" && (
                  <button
                    type="button"
                    onClick={() => onUnsave(intern._id, intern.role)}
                    className="px-3 py-2 text-red-500 hover:bg-red-50 hover:border-red-300 border border-red-200 text-xs font-semibold rounded-full transition-all flex items-center gap-1 cursor-pointer"
                    title="Remove from saved"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Unsave
                  </button>
                )}
              </div>
            </motion.div>
          );
        })
      ) : (
        <div
          data-testid="saved-internships-empty"
          className="bg-white rounded-2xl p-10 border border-gray-200 shadow-sm text-center flex flex-col items-center"
        >
          <div className="w-14 h-14 rounded-full bg-[#E6F7F3] flex items-center justify-center text-[#4B9C93] mb-4">
            <Bookmark className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-gray-900 mb-1">
            {hasSearchFilter && totalSavedCount > 0
              ? "No matching saved internships"
              : "No saved internships"}
          </h3>
          <p className="text-sm text-gray-500 max-w-[320px] mb-5">
            {hasSearchFilter && totalSavedCount > 0
              ? "Try a different role, company, or skill search term."
              : "Click the bookmark button on any internship card in the Discovery Deck to save it here."}
          </p>
          {typeof onBrowseInternships === "function" ? (
            <button
              type="button"
              onClick={onBrowseInternships}
              className="px-6 py-2.5 rounded-full bg-[#4B9C93] text-white text-sm font-semibold hover:bg-[#3d867e] transition-all cursor-pointer"
            >
              Go to Discovery Deck
            </button>
          ) : (
            <Link
              href={browseHref}
              className="px-6 py-2.5 rounded-full bg-[#4B9C93] text-white text-sm font-semibold hover:bg-[#3d867e] transition-all"
            >
              Go to Discovery Deck
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
