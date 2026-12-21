
"use client";

import { useState } from "react";
import { BadgeCheck, Pencil, Download, Upload, Share2, Check } from "lucide-react";
import StudentRoleTag from "@/components/StudentRoleTag";
import { sharePortfolio } from "@/features/profile/profileUtils.mjs";

export default function ProfileHeader({
  data,
  onEdit,
  onUploadResume,
  onDownloadResume,
  downloadingResume = false,
}) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const res = await sharePortfolio({
      username: data?.username,
      id: data?.id,
      name: data?.name,
    });
    if (res?.shared && res.method === "clipboard") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        {/* Profile Avatar */}
        <div className="relative h-24 w-24 shrink-0">
          {data.profileIcon ? (
            <img
              src={data.profileIcon}
              alt={data.name || "Profile"}
              className="h-24 w-24 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gray-100 text-3xl font-semibold text-gray-600">
              {data.name?.charAt(0)?.toUpperCase() || "U"}
            </div>
          )}
        </div>

        {/* Profile Information */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">
              {data.name || "Your Name"}
            </h1>

            {data.isVerified && (
              <BadgeCheck
                size={20}
                className="text-blue-600"
                aria-label="Verified"
              />
            )}
          </div>

          {data.email && (
            <p className="mt-1 text-sm text-gray-600">{data.email}</p>
          )}

          {data.college && (
            <p className="mt-1 text-sm text-gray-600">
              🎓 {data.college}
            </p>
          )}

          {data.location && (
            <p className="mt-1 text-sm text-gray-600">
              📍 {data.location}
            </p>
          )}

          {data.role && (
            <div className="mt-3">
              <StudentRoleTag tag={data.role} />
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <Pencil size={16} />
            Edit Profile
          </button>

          {data.resumeUrl ? (
            <button
              type="button"
              onClick={onDownloadResume}
              disabled={downloadingResume}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={16} />
              {downloadingResume ? "Downloading..." : "Download Resume"}
            </button>
          ) : (
            <button
              type="button"
              onClick={onUploadResume || onEdit}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
            >
              <Upload size={16} />
              Add Resume
            </button>
          )}

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share Portfolio"
            title={copied ? "Link Copied!" : "Share Portfolio"}
            className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-gray-900 hover:bg-gray-50 cursor-pointer transition-colors"
          >
            {copied ? <Check size={18} className="text-gray-900" /> : <Share2 size={18} className="text-gray-900" />}
          </button>
        </div>
      </div>
    </section>
  );
}
