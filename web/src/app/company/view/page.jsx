"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  MapPin,
  Globe,
  Mail,
  Phone,
  Calendar,
  Users,
  Award,
  ShieldCheck,
  Briefcase,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Share2,
  Check,
  Monitor,
  Clock,
  Wallet,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import CompanyLogo from "@/components/CompanyLogo";
import { companyService } from "@/services/apiClient";
import {
  formatLocation,
  formatStipend,
  formatWorkMode,
  normalizeExternalUrl,
  resolveKnownCompanyLogo,
  slugifyCompanyHandle,
} from "@/lib/internshipDeck";

function extractCompanyHandleFromPath(pathname = "") {
  if (pathname.startsWith("/company/@") && pathname.length > "/company/@".length) {
    return decodeURIComponent(pathname.slice("/company/@".length).split("/")[0] || "").trim();
  }
  return "";
}

function PublicCompanyProfileContent() {
  const queryHandle = useSearchParams().get("handle") || useSearchParams().get("id") || "";
  const [pathHandle, setPathHandle] = useState("");
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const fromPath = extractCompanyHandleFromPath(window.location.pathname || "");
    if (fromPath) {
      setPathHandle(fromPath);
    }
  }, []);

  const rawHandle = (queryHandle || pathHandle || "").trim().replace(/^@+/, "");

  useEffect(() => {
    if (!rawHandle) {
      setLoading(false);
      setError("Company handle is missing.");
      return;
    }

    let active = true;
    setLoading(true);
    setError("");

    companyService
      .getByHandle(rawHandle)
      .then((data) => {
        if (!active) return;
        setCompany(data);
        const canonicalSlug = data?.username || slugifyCompanyHandle(data?.companyName || rawHandle);
        if (
          typeof window !== "undefined" &&
          canonicalSlug &&
          !window.location.pathname.startsWith("/company/@")
        ) {
          window.history.replaceState(
            null,
            "",
            `/company/@${encodeURIComponent(canonicalSlug)}`
          );
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setCompany(null);
        setError(err?.message || "Company profile not found.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [rawHandle]);

  const handleShare = () => {
    if (typeof window === "undefined") return;
    const slug = company?.username || slugifyCompanyHandle(company?.companyName || rawHandle);
    const shareUrl = `${window.location.origin}/company/@${encodeURIComponent(slug)}`;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const displayName = company?.companyName || company?.name || "";
  const resolvedLogo = resolveKnownCompanyLogo(company?.logo, displayName || rawHandle);
  const websiteHref = normalizeExternalUrl(company?.website);
  const activeJobs = Array.isArray(company?.activeJobs) ? company.activeJobs : [];
  const awards = Array.isArray(company?.awards) ? company.awards : [];
  const certifications = Array.isArray(company?.certifications) ? company.certifications : [];
  const isComplete = Number(company?.completionPercentage || 0) >= 100;

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative min-w-0 overflow-x-hidden">
        <DashboardHeader
          title={displayName || "Company Profile"}
          subtitle="Verified organization profile, culture overview, and active internship openings"
        />

        <main className="flex-1 p-4 sm:p-8 max-w-6xl mx-auto w-full space-y-6">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-3">
            <Link
              href="/internships"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors shadow-2xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Internships
            </Link>

            {company && (
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied Link
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-[#4B9C93]" />
                    Share Profile
                  </>
                )}
              </button>
            )}
          </div>

          {loading ? (
            <div className="bg-white rounded-3xl border border-gray-100 p-16 text-center space-y-4 shadow-sm">
              <div className="w-10 h-10 border-4 border-[#4B9C93]/20 border-t-[#4B9C93] rounded-full animate-spin mx-auto" />
              <p className="text-sm font-semibold text-gray-600">Loading company profile...</p>
            </div>
          ) : error || !company ? (
            <div className="bg-white rounded-3xl border border-gray-100 p-12 text-center space-y-4 shadow-sm">
              <div className="w-14 h-14 rounded-2xl bg-teal-50 text-[#4B9C93] flex items-center justify-center mx-auto border border-[#4B9C93]/20">
                <Building2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg sm:text-xl font-bold text-gray-900">
                  Company Profile Not Found
                </h1>
                <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
                  {error || "We couldn't find a public company profile matching this handle."}
                </p>
              </div>
              <Link
                href="/internships"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs sm:text-sm font-bold transition-colors shadow-xs"
              >
                Explore Internships
              </Link>
            </div>
          ) : (
            <>
              {/* Hero Banner Card */}
              <div className="relative rounded-3xl overflow-hidden bg-white border border-gray-100 shadow-sm">
                <div className="min-h-[12rem] sm:min-h-[13.5rem] bg-gradient-to-br from-[#4B9C93] via-[#3d867e] to-[#255e57] relative p-6 flex flex-col justify-between overflow-hidden">
                  <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-white/5 blur-2xl" />
                    <div className="absolute bottom-0 right-1/4 w-80 h-80 rounded-full bg-teal-200/5 blur-3xl" />
                    <svg
                      className="absolute inset-0 w-full h-full opacity-[0.06]"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <defs>
                        <pattern
                          id="public-banner-dots"
                          width="28"
                          height="28"
                          patternUnits="userSpaceOnUse"
                        >
                          <circle cx="2" cy="2" r="1.5" fill="#FFFFFF" />
                        </pattern>
                      </defs>
                      <rect width="100%" height="100%" fill="url(#public-banner-dots)" />
                    </svg>
                  </div>

                  {/* Top Badges */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-semibold border border-white/20">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                      <span>
                        {company.isVerified ? "Verified Enterprise Partner" : "ShowMySkills Employer"}
                      </span>
                    </div>

                    {isComplete && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/25 backdrop-blur-md text-white text-xs font-semibold border border-emerald-300/40">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200" />
                        <span>100% Complete Profile</span>
                      </div>
                    )}
                  </div>

                  {/* Company Name & Tagline */}
                  <div className="relative z-10 pt-4 pb-14 sm:pb-2 sm:pl-[148px] text-center sm:text-left space-y-1">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                        {displayName}
                      </h1>
                      {company.username && (
                        <span className="text-xs sm:text-sm font-semibold text-teal-100/90">
                          @{company.username}
                        </span>
                      )}
                      {company.isVerified && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-bold border border-white/30">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                          Verified
                        </span>
                      )}
                    </div>
                    {company.tagline && (
                      <p className="text-xs sm:text-sm text-teal-50/90 max-w-2xl font-medium leading-relaxed">
                        {company.tagline}
                      </p>
                    )}
                  </div>
                </div>

                {/* Profile Bar */}
                <div className="px-6 pb-6 pt-0 relative flex flex-col sm:flex-row sm:items-end justify-between gap-6 -mt-16 sm:-mt-14">
                  <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 text-center sm:text-left flex-1 min-w-0">
                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-white p-2 shadow-lg border border-gray-100 flex items-center justify-center shrink-0">
                      <CompanyLogo
                        src={resolvedLogo}
                        companyName={displayName}
                        className="w-full h-full rounded-2xl object-contain p-1.5 bg-white border border-gray-100"
                        fallbackClassName="w-full h-full rounded-2xl bg-gradient-to-tr from-[#E6F7F3] to-teal-50 border border-[#4B9C93]/20 flex items-center justify-center text-[#4B9C93] font-extrabold text-3xl tracking-wider select-none"
                      />
                    </div>

                    <div className="pt-2 sm:pt-0 pb-1">
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-5 gap-y-2 text-xs font-medium text-gray-500">
                        {company.location && (
                          <span className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#4B9C93]" />
                            <span>{company.location}</span>
                          </span>
                        )}
                        {company.companySize && (
                          <span className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#4B9C93]" />
                            <span>
                              {company.companySize.toLowerCase().includes("employee")
                                ? company.companySize
                                : /^\d+$/.test(company.companySize.trim())
                                ? `${company.companySize.trim()} employees`
                                : `${company.companySize} employees`}
                            </span>
                          </span>
                        )}
                        {company.establishedYear && (
                          <span className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#4B9C93]" />
                            <span>Est. {company.establishedYear}</span>
                          </span>
                        )}
                        {websiteHref && (
                          <a
                            href={websiteHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-[#4B9C93] hover:underline"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            <span>{company.website.replace(/^https?:\/\//i, "")}</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab("postings")}
                      className="px-5 py-2.5 rounded-2xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer"
                    >
                      View Open Roles ({activeJobs.length})
                    </button>
                  </div>
                </div>

                {/* Stats Bar */}
                <div className="border-t border-gray-100 bg-gray-50/70 grid grid-cols-2 sm:grid-cols-4 divide-x divide-gray-100 py-3.5 px-6">
                  <div className="text-center py-1">
                    <p className="text-base sm:text-lg font-extrabold text-gray-900">
                      {company.stats?.activePostings ?? activeJobs.length} Roles
                    </p>
                    <p className="text-xs text-gray-500 font-medium">Active Postings</p>
                  </div>
                  <div className="text-center py-1">
                    <p className="text-base sm:text-lg font-extrabold text-gray-900">
                      {company.stats?.internsHired ?? 0} Candidates
                    </p>
                    <p className="text-xs text-gray-500 font-medium">Interns Hired</p>
                  </div>
                  <div className="text-center py-1">
                    <p className="text-base sm:text-lg font-extrabold text-gray-900">
                      {company.stats?.ppoConversion ?? 0}% Rate
                    </p>
                    <p className="text-xs text-gray-500 font-medium">PPO Conversion</p>
                  </div>
                  <div className="text-center py-1">
                    <p className="text-base sm:text-lg font-extrabold text-gray-900">
                      {company.stats?.rating || "5.0 / 5.0"}
                    </p>
                    <p className="text-xs text-gray-500 font-medium">Rating</p>
                  </div>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="flex items-center gap-2 border-b border-gray-200 overflow-x-auto pb-1">
                {[
                  { id: "overview", label: "Overview & Culture" },
                  { id: "postings", label: `Active Openings (${activeJobs.length})` },
                  { id: "awards", label: "Certifications & Awards" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-[#4B9C93] text-white shadow-xs"
                        : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Overview Tab */}
              {activeTab === "overview" && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 space-y-6">
                    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm space-y-4">
                      <h2 className="text-lg font-bold text-gray-900">About {displayName}</h2>
                      {company.aboutCompany ? (
                        <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-line">
                          {company.aboutCompany}
                        </p>
                      ) : (
                        <p className="text-xs text-gray-400">
                          {displayName} hasn&apos;t added a detailed company overview yet.
                        </p>
                      )}
                    </div>

                    {activeJobs.length > 0 && (
                      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-lg font-bold text-gray-900">Featured Open Roles</h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab("postings")}
                            className="text-xs font-bold text-[#4B9C93] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            See all <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {activeJobs.slice(0, 4).map((job) => (
                            <Link
                              key={job.id}
                              href={`/internships/details?id=${encodeURIComponent(job.id)}`}
                              className="p-4 rounded-2xl border border-gray-100 hover:border-[#4B9C93]/40 bg-slate-50/50 hover:bg-white transition-all space-y-2"
                            >
                              <h3 className="font-bold text-sm text-gray-900 line-clamp-1">
                                {job.role}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                                <span className="inline-flex items-center gap-1">
                                  <Monitor className="w-3 h-3" />
                                  {formatWorkMode(job.mode)}
                                </span>
                                {job.duration && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {job.duration}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-bold text-[#4B9C93]">
                                {formatStipend(job)}
                              </p>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Contact Card */}
                  <div className="space-y-6">
                    <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-gray-400">
                        Contact & Hiring Team
                      </h3>
                      <div className="space-y-3 text-xs sm:text-sm text-gray-700">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Mail className="w-4 h-4 text-[#4B9C93] shrink-0" />
                          {company.email ? (
                            <a
                              href={`mailto:${company.email}`}
                              className="hover:underline truncate"
                            >
                              {company.email}
                            </a>
                          ) : (
                            <span className="text-gray-400">Not specified</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Phone className="w-4 h-4 text-[#4B9C93] shrink-0" />
                          {company.phone ? (
                            <a href={`tel:${company.phone}`} className="hover:underline truncate">
                              {company.phone}
                            </a>
                          ) : (
                            <span className="text-gray-400">Not specified</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Globe className="w-4 h-4 text-[#4B9C93] shrink-0" />
                          {websiteHref ? (
                            <a
                              href={websiteHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:underline truncate text-[#4B9C93]"
                            >
                              {company.website}
                            </a>
                          ) : (
                            <span className="text-gray-400">No website provided</span>
                          )}
                        </div>
                        {company.location && (
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MapPin className="w-4 h-4 text-[#4B9C93] shrink-0" />
                            <span className="truncate">{company.location}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Active Openings Tab */}
              {activeTab === "postings" && (
                <div className="space-y-4">
                  <h2 className="text-lg font-bold text-gray-900">
                    Current Open Internships at {displayName}
                  </h2>

                  {activeJobs.length === 0 ? (
                    <div className="py-12 bg-white rounded-3xl border border-gray-100 text-center text-xs text-gray-400">
                      No active internship openings posted yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {activeJobs.map((job) => (
                        <Link
                          key={job.id}
                          href={`/internships/details?id=${encodeURIComponent(job.id)}`}
                          className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm flex flex-col justify-between hover:border-[#4B9C93]/40 transition-all"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E6F7F3] text-[#0D9488]">
                                {job.employmentType || "Internship"}
                              </span>
                              <span className="text-[11px] text-gray-400">
                                {formatWorkMode(job.mode)}
                              </span>
                            </div>
                            <h3 className="font-extrabold text-base text-gray-900">{job.role}</h3>
                            <p className="text-xs text-gray-500">
                              {[formatLocation(job.location, job.mode), job.duration]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                            <p className="text-xs font-bold text-[#4B9C93] flex items-center gap-1 pt-1">
                              <Wallet className="w-3.5 h-3.5" />
                              {formatStipend(job)}
                            </p>
                          </div>

                          <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-between text-xs font-bold text-[#4B9C93]">
                            <span>View Details</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Awards Tab */}
              {activeTab === "awards" && (
                <div>
                  {awards.length === 0 && certifications.length === 0 ? (
                    <div className="py-12 bg-white rounded-3xl border border-gray-100 text-center text-xs text-gray-400">
                      No institutional awards or certifications added yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {awards.map((award, i) => (
                        <div
                          key={`award-${i}`}
                          className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-2.5"
                        >
                          <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                            <Award className="w-5 h-5" />
                          </div>
                          <h4 className="font-bold text-gray-900 text-sm">{award.name}</h4>
                          <p className="text-xs text-gray-500">
                            {[award.category, award.receivedYear].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                      ))}
                      {certifications.map((cert, i) => (
                        <div
                          key={`cert-${i}`}
                          className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-2.5"
                        >
                          <div className="w-10 h-10 rounded-2xl bg-[#E6F7F3] text-[#0D9488] flex items-center justify-center">
                            <Briefcase className="w-5 h-5" />
                          </div>
                          <h4 className="font-bold text-gray-900 text-sm">{cert.name}</h4>
                          <p className="text-xs text-gray-500">
                            {cert.issuingBody || "Verified Certification"}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function PublicCompanyProfilePage() {
  return (
    <Suspense fallback={null}>
      <PublicCompanyProfileContent />
    </Suspense>
  );
}
