"use client";

import { Award, Briefcase, Globe, Trophy } from "lucide-react";
import { getProfileDisplayDetails } from "@/features/profile/profileUtils.mjs";

function renderLinkIcon(key) {
  const normalized = String(key || "").toLowerCase();
  if (normalized.includes("github")) {
    return (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
      </svg>
    );
  }
  if (normalized.includes("linkedin")) {
    return (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
      </svg>
    );
  }
  return <Globe className="w-5 h-5" aria-hidden="true" />;
}

/**
 * ProfileDetailsCards — Conditionally renders student profile details saved from
 * Settings (headline, open-to-work note, phone, academic details, experience level,
 * clickable social/portfolio links, interests, certifications, and achievements).
 * Sections or fields without saved values are omitted completely.
 */
export default function ProfileDetailsCards({ data, showHeadline = true }) {
  const details = getProfileDisplayDetails(data);

  return (
    <>
      {details.hasDetailsCardContent && (
        <section
          id="profile-details-card"
          data-testid="profile-details-card"
          className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-1.5">
            <h3 className="text-lg font-bold text-gray-900">Profile Details</h3>
            {showHeadline && details.headline && (
              <p className="text-sm font-medium text-gray-700">{details.headline}</p>
            )}
            {details.openToWorkMessage && (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
                <Briefcase className="w-3.5 h-3.5 shrink-0" />
                <span>{details.openToWorkMessage}</span>
              </p>
            )}
          </div>

          {details.detailItems.length > 0 && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {details.detailItems.map((item) => (
                <div key={item.key} className="rounded-xl bg-gray-50 border border-gray-100 px-4 py-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    {item.label}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-gray-900 break-words">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {details.links.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Links</p>
              <div className="flex flex-wrap gap-2.5">
                {details.links.map((link) => (
                  <a
                    key={link.key}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={link.label}
                    aria-label={link.label}
                    className="w-10 h-10 rounded-xl border border-[#4B9C93]/30 bg-[#E6F7F3] text-[#0D9488] hover:bg-[#4B9C93] hover:text-white hover:border-[#4B9C93] transition-colors inline-flex items-center justify-center shadow-2xs"
                  >
                    {renderLinkIcon(link.key || link.label)}
                  </a>
                ))}
              </div>
            </div>
          )}

          {details.interests.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Interests</p>
              <div className="flex flex-wrap gap-2">
                {details.interests.map((interest, index) => (
                  <span
                    key={`${interest}-${index}`}
                    className="px-3 py-1 rounded-full text-xs font-medium bg-gray-50 text-gray-700 border border-gray-200"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {details.certifications.length > 0 && (
        <section
          id="certifications-card"
          data-testid="certifications-card"
          className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8"
        >
          <div className="flex items-center gap-2 mb-4">
            <Award className="w-5 h-5 text-[#4B9C93]" />
            <h3 className="text-lg font-bold text-gray-900">Certifications</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {details.certifications.map((cert, index) => (
              <div
                key={`${cert.name}-${cert.issuingOrganization}-${index}`}
                className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-1"
              >
                {cert.name && (
                  <p className="text-sm font-bold text-gray-900">{cert.name}</p>
                )}
                {cert.issuingOrganization && (
                  <p className="text-xs font-medium text-gray-600">{cert.issuingOrganization}</p>
                )}
                {cert.validationDate && (
                  <p className="text-[11px] text-gray-500">Issued {cert.validationDate}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {details.achievements.length > 0 && (
        <section
          id="achievements-card"
          data-testid="achievements-card"
          className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8"
        >
          <div className="flex items-center gap-2 mb-4">
            <Trophy className="w-5 h-5 text-[#4B9C93]" />
            <h3 className="text-lg font-bold text-gray-900">Achievements</h3>
          </div>
          <ul className="space-y-2.5">
            {details.achievements.map((item, index) => (
              <li
                key={`${item.achievement}-${item.year}-${index}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3"
              >
                <span className="text-sm font-medium text-gray-900">{item.achievement}</span>
                {item.year && (
                  <span className="text-xs font-semibold text-gray-500">{item.year}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
