"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle, Search, X } from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import SavedInternshipsView from "@/features/internships/SavedInternshipsView";
import {
  deriveStudentEligibilityFromUser,
  filterSavedInternshipActions,
  resolveSavedPageAccess,
} from "@/features/internships/feedUtils.mjs";
import { getUserInternshipsPath, useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/services/apiClient";

export default function StudentSavedInternshipsPage() {
  const router = useRouter();
  const { user: authUser, authResolved, hasSession } = useAuth();

  const [savedActions, setSavedActions] = useState([]);
  const [serverEligibility, setServerEligibility] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gateError, setGateError] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [toastMessage, setToastMessage] = useState("");

  const derivedEligibility = useMemo(
    () => deriveStudentEligibilityFromUser(authUser),
    [authUser]
  );

  const effectiveEligibility = serverEligibility || derivedEligibility;

  const access = useMemo(
    () =>
      resolveSavedPageAccess({
        authResolved,
        hasSession,
        user: authUser,
        eligibility: effectiveEligibility,
        gateError,
      }),
    [authResolved, hasSession, authUser, effectiveEligibility, gateError]
  );

  const showToast = useCallback((message) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(""), 2500);
  }, []);

  const fetchSavedInternships = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      const result = await apiRequest("/internship-actions/my-actions?tab=saved");
      if (result?.eligibility) {
        setServerEligibility(result.eligibility);
      }
      if (result?.success && Array.isArray(result.data)) {
        setSavedActions(result.data);
        setGateError(null);
      }
    } catch (error) {
      const code = error?.data?.code || error?.code;
      if (
        error?.status === 403 ||
        code === "VERIFICATION_REQUIRED" ||
        code === "GRADUATION_EXPIRED"
      ) {
        setSavedActions([]);
        setServerEligibility(error?.data?.eligibility || null);
        setGateError({
          code: code || "VERIFICATION_REQUIRED",
          message:
            error?.message ||
            "Student profile verification is required to view saved internships.",
        });
      } else if (error?.status === 401) {
        router.replace("/login");
      } else {
        setLoadError(error?.message || "Unable to load saved internships.");
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (access.status === "checking") return;

    if (access.status === "redirect_login") {
      setLoading(false);
      router.replace("/login");
      return;
    }

    if (access.status === "redirect_role") {
      setLoading(false);
      router.replace(getUserInternshipsPath(authUser));
      return;
    }

    if (access.status === "blocked") {
      setSavedActions([]);
      setLoading(false);
      return;
    }

    fetchSavedInternships();
  }, [access.status, authUser, router, fetchSavedInternships]);

  const allSavedItems = useMemo(
    () => filterSavedInternshipActions(savedActions, ""),
    [savedActions]
  );

  const filteredSavedItems = useMemo(
    () => filterSavedInternshipActions(savedActions, searchQuery),
    [savedActions, searchQuery]
  );

  const handleUnsave = async (internshipId, roleTitle) => {
    try {
      await apiRequest(`/internship-actions/${encodeURIComponent(internshipId)}/action`, "POST", {
        action: "unsaved",
      });
      setSavedActions((previous) =>
        previous.map((item) =>
          String(item?.internship?._id || item?.internship) === String(internshipId)
            ? { ...item, saved: false }
            : item
        )
      );
      showToast(`Removed "${roleTitle || "Internship"}" from saved`);
    } catch (error) {
      const code = error?.data?.code || error?.code;
      if (
        error?.status === 403 ||
        code === "VERIFICATION_REQUIRED" ||
        code === "GRADUATION_EXPIRED"
      ) {
        setSavedActions([]);
        setGateError({
          code: code || "VERIFICATION_REQUIRED",
          message: error?.message,
        });
        return;
      }
      showToast(error?.message || "Unable to unsave internship.");
    }
  };

  const isRedirecting =
    access.status === "redirect_login" || access.status === "redirect_role";

  return (
    <div className="h-screen bg-[#F7F9F9] flex overflow-hidden">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col h-screen overflow-hidden relative">
        <DashboardHeader
          title="Saved Internships"
          subtitle="Review and apply to internships you have bookmarked"
        />

        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              className="absolute top-20 left-1/2 -translate-x-1/2 z-50 bg-gray-900/90 text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg flex items-center gap-2"
            >
              <CheckCircle className="w-3.5 h-3.5 text-[#4B9C93]" />
              {toastMessage}
            </motion.div>
          )}
        </AnimatePresence>

        <main className="flex-1 flex flex-col items-center px-4 sm:px-6 pt-5 pb-8 overflow-y-auto min-h-0">
          {access.status === "checking" || isRedirecting ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-gray-500">
              <div className="w-8 h-8 border-4 border-[#4B9C93]/20 border-t-[#4B9C93] rounded-full animate-spin" />
              {isRedirecting ? "Redirecting..." : "Checking access..."}
            </div>
          ) : (
            <>
              {access.status === "allowed" && (
                <div className="w-full max-w-[720px] mb-5">
                  <div className="relative flex items-center bg-white border-2 border-[#E5E6E5] rounded-full h-11 sm:h-12 px-4 sm:px-5 shadow-xs focus-within:border-[#4B9C93] focus-within:ring-2 focus-within:ring-[#4B9C93]/15 transition-all">
                    <Search className="w-4 h-4 text-[#292D32] shrink-0" strokeWidth={2} />
                    <input
                      id="saved-internship-search"
                      type="text"
                      placeholder="Search saved internships by role, company, or skill..."
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      className="w-full bg-transparent pl-3 pr-2 text-xs sm:text-sm font-medium text-[#101828] placeholder:text-[#67727A]/80 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear saved search"
                        className="p-1 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {loadError && access.status === "allowed" ? (
                <div className="w-full max-w-[720px] rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700 space-y-3">
                  <p>{loadError}</p>
                  <button
                    type="button"
                    onClick={fetchSavedInternships}
                    className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <SavedInternshipsView
                  savedItems={filteredSavedItems}
                  totalSavedCount={allSavedItems.length}
                  loading={loading}
                  isBlocked={access.status === "blocked"}
                  isGraduationExpired={access.expired}
                  blockedMessage={access.message}
                  hasSearchFilter={Boolean(searchQuery.trim())}
                  onUnsave={handleUnsave}
                  browseHref="/student/internships"
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
