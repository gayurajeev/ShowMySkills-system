"use client";

import { Award, Briefcase, ExternalLink, Trophy } from "lucide-react";
import { getProfileDisplayDetails } from "@/features/profile/profileUtils.mjs";

/**
 * ProfileDetailsCards — Conditionally renders student profile details saved from
 * Settings (headline, open-to-work note, phone, academic details, experience level,
 * clickable social/portfolio links, interests, certifications, and achievements).
 * Sections or fields without saved values are omitted completely.
 */
export default function ProfileDetailsCards({ data }) {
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
            {details.headline && (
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
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#4B9C93]/30 bg-[#E6F7F3] px-3.5 py-1.5 text-xs font-semibold text-[#0D9488] hover:bg-[#d2f2ea] transition-colors"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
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
