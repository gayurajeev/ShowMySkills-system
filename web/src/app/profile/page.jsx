"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import ProfileHeader from "@/features/profile/ProfileHeader";
import CompletionBanner from "@/features/profile/CompletionBanner";
import ReputationCard from "@/features/profile/ReputationCard";
import AboutCard from "@/features/profile/AboutCard";
import ProfileDetailsCards from "@/features/profile/ProfileDetailsCards";
import SkillsCard from "@/features/profile/SkillsCard";
import ProjectsCard from "@/features/profile/ProjectsCard";
import { formatProfileData, getMissingStudentProfileFields } from "@/features/profile/profileUtils.mjs";
import { authService, uploadService } from "@/services/apiClient";

/**
 * StudentProfilePage — Fetches live student profile from MongoDB via API.
 */
export default function StudentProfilePage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [pageError, setPageError] = useState("");

  const loadProfile = useCallback(async () => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) throw new Error("Your profile could not be loaded. Please sign in again.");
    setUser(currentUser);
    setData(formatProfileData(currentUser));
    return currentUser;
  }, []);

  useEffect(() => {
    let isMounted = true;
    loadProfile().catch((err) => {
      if (isMounted) setPageError(err.message || "Failed to load your profile.");
    }).finally(() => {
      if (isMounted) setLoading(false);
    });
    return () => {
      isMounted = false;
    };
  }, [loadProfile]);

  const goToProfileSettings = useCallback(() => {
    setPageError("");
    router.push("/settings");
  }, [router]);

  const downloadResume = async () => {
    if (!user?.resumeUrl) {
      setPageError("No resume is available yet. Add one from Edit Profile.");
      return;
    }
    setResumeBusy(true);
    setPageError("");
    try {
      const blob = await uploadService.downloadResume(user.resumeUrl);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      const pathname = new URL(user.resumeUrl, window.location.origin).pathname;
      anchor.download = decodeURIComponent(pathname.split("/").pop()) || "resume";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      setPageError(error.message || "Resume download failed. Please try again.");
    } finally {
      setResumeBusy(false);
    }
  };

  const missingFields = user ? getMissingStudentProfileFields(user) : [];

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      {/* ──── Left Sidebar ──── */}
      <DashboardSidebar />

      {/* ──── Main Content Area ──── */}
      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen">
        {/* ──── Top Header Bar ──── */}
        <DashboardHeader />

        {/* ──── Scrollable Content ──── */}
        <main className="flex-1 overflow-y-auto px-6 sm:px-8 py-6">
          <div className="max-w-[900px] mx-auto space-y-5">
            {pageError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{pageError}</p>}
            {loading ? (
              <div className="space-y-4">
                <div className="h-44 bg-white rounded-2xl animate-pulse border border-gray-100" />
                <div className="h-16 bg-white rounded-2xl animate-pulse border border-gray-100" />
                <div className="h-40 bg-white rounded-2xl animate-pulse border border-gray-100" />
              </div>
            ) : data ? (
              <>
                {/* Profile Identity Card */}
                <ProfileHeader
                  data={data}
                  onEdit={goToProfileSettings}
                  onUploadResume={goToProfileSettings}
                  onDownloadResume={downloadResume}
                  downloadingResume={resumeBusy}
                />

                {/* Profile Completion Progress */}
                <CompletionBanner
                  percentage={data.completionPercentage}
                  missingFields={missingFields}
                  onComplete={goToProfileSettings}
                  verificationStatus={data.studentVerificationStatus}
                  isIdentityVerified={data.isIdentityVerified}
                />
                {!data.isIdentityVerified && Number(data.completionPercentage) >= 100 && (
                  <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-gray-100 shadow-sm px-6 py-4">
                    <div>
                      <p className="text-sm font-bold text-gray-900">Student Identity Verification</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Upload your student ID card to unlock saved internships and full role details.
                      </p>
                    </div>
                    <Link
                      href="/verification"
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 px-4 py-2 text-xs font-bold text-[#0D9488] hover:bg-[#d2f2ea] whitespace-nowrap transition-colors"
                    >
                      Verify profile
                    </Link>
                  </section>
                )}

                {/* Campus Ambassador Status / Request */}
                {data.role === "student" && (
                  <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-gray-100 shadow-sm px-6 py-4">
                    <div>
                      <p className="text-sm font-bold text-gray-900">Campus Ambassador</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {data.ambassadorStatus === "approved" || data.roleTag === "Ambassador"
                          ? "You are an admin-verified Campus Ambassador. Manage Launchpad and internships."
                          : data.ambassadorStatus === "pending"
                          ? "Your Campus Ambassador request is pending admin verification."
                          : "Verify your company email ID and request Campus Ambassador access to manage Launchpad."}
                      </p>
                    </div>
                    {data.ambassadorStatus === "approved" || data.roleTag === "Ambassador" ? (
                      <Link
                        href="/ambassador/launchpad"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#009689] px-4 py-2 text-xs font-bold text-white hover:bg-[#007e73] whitespace-nowrap transition-colors"
                      >
                        Open Ambassador Launchpad
                      </Link>
                    ) : data.ambassadorStatus === "pending" ? (
                      <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-3.5 py-1.5 text-xs font-bold text-amber-700 whitespace-nowrap">
                        Pending Verification
                      </span>
                    ) : (
                      <Link
                        href="/signup?role=ambassador"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 px-4 py-2 text-xs font-bold text-[#0D9488] hover:bg-[#d2f2ea] whitespace-nowrap transition-colors"
                      >
                        Request Ambassador Access
                      </Link>
                    )}
                  </section>
                )}

                {/* Skill Reputation Score */}
                <ReputationCard data={data} />

                {/* About */}
                <AboutCard text={data.aboutText} />

                {/* Additional Settings Profile Details, Certifications & Achievements */}
                <ProfileDetailsCards data={data} />

                {/* Skills */}
                <SkillsCard skills={data.skillsList} />

                {/* Projects */}
                <ProjectsCard projects={data.projectsList} />
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center text-gray-500">
                No profile found in database.
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
