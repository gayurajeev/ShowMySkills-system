"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Share2, Check } from "lucide-react";
import DashboardHeader from "@/components/DashboardHeader";
import DashboardSidebar from "@/components/DashboardSidebar";
import AboutCard from "@/features/profile/AboutCard";
import ProfileDetailsCards from "@/features/profile/ProfileDetailsCards";
import SkillsCard from "@/features/profile/SkillsCard";
import ProjectsCard from "@/features/profile/ProjectsCard";
import StudentRoleTag from "@/components/StudentRoleTag";
import { formatProfileData, sharePortfolio } from "@/features/profile/profileUtils.mjs";
import { peopleService } from "@/services/apiClient";

function PublicPortfolio() {
  const queryId = useSearchParams().get("id");
  const [pathHandle, setPathHandle] = useState("");
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pathname = window.location.pathname || "";
    if (pathname.startsWith("/@") && pathname.length > 2) {
      const slug = decodeURIComponent(pathname.slice(2).split("/")[0] || "").trim();
      if (slug) setPathHandle(`@${slug}`);
    }
  }, []);

  const id = queryId || pathHandle;

  useEffect(() => {
    if (!id) return;
    let active = true;
    peopleService.getById(encodeURIComponent(id)).then((profile) => {
      if (!active) return;
      const formatted = formatProfileData(profile);
      setResult({ id, profile: formatted });
      if (typeof window !== "undefined" && profile?.username && !window.location.pathname.startsWith("/@")) {
        window.history.replaceState(null, "", `/@${encodeURIComponent(profile.username)}`);
      }
    }).catch(() => {
      if (active) setResult({ id, profile: null });
    });
    return () => { active = false; };
  }, [id]);

  const profile = id && result?.id === id ? result.profile : null;

  return (
    <div className="min-h-screen bg-[#F7F9F9]">
      <DashboardSidebar />
      <main className="md:ml-[220px]">
        <DashboardHeader title="Portfolio" subtitle={null} />
        <div className="mx-auto max-w-[900px] space-y-5 p-6">
          {profile ? (
            <>
              <section className="bg-white rounded-2xl border border-gray-100 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    {profile.profileIcon && (
                      <img src={profile.profileIcon} alt={profile.name || ""} className="w-16 h-16 rounded-xl object-cover shrink-0 border border-gray-100" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-xl font-bold text-gray-900">{profile.name}</h2>
                        {profile.isIdentityVerified && (
                          <span
                            title="Verified Student"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700"
                          >
                            <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Verified</span>
                          </span>
                        )}
                        {profile.username && (
                          <span className="text-xs font-semibold text-[#0D9488] bg-[#CCFBF1]/70 px-2.5 py-0.5 rounded-full">
                            @{profile.username}
                          </span>
                        )}
                      </div>
                      {profile.headline && <p className="text-sm text-gray-600 mt-0.5">{profile.headline}</p>}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500 mt-1.5">
                        {profile.college && <span>{profile.college}</span>}
                        {profile.location && <span>• {profile.location}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap shrink-0 sm:self-start">
                    <StudentRoleTag tag={profile.role} size="sm" />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await sharePortfolio({
                          username: profile.username,
                          id: profile.id || id,
                          name: profile.name,
                        });
                        if (res?.shared && res.method === "clipboard") {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2500);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#4B9C93]/40 bg-[#E6F7F3] hover:bg-[#d2f2ea] text-[#0F5A51] text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copied ? "Link Copied!" : "Share Portfolio"}</span>
                    </button>
                    {profile.resumeUrl && (
                      <a
                        href={profile.resumeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold shadow-xs transition-colors shrink-0"
                      >
                        View Resume
                      </a>
                    )}
                  </div>
                </div>
              </section>
              <AboutCard text={profile.aboutText} />
              <ProfileDetailsCards data={profile} showHeadline={false} />
              <SkillsCard skills={profile.skillsList} />
              <ProjectsCard projects={profile.projectsList} />
            </>
          ) : <p role="status">{id && result?.id !== id ? "Loading portfolio…" : "This public portfolio is unavailable."}</p>}
        </div>
      </main>
    </div>
  );
}

export default function PublicPortfolioPage() {
  return <Suspense fallback={null}><PublicPortfolio /></Suspense>;
}
