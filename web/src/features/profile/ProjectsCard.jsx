"use client";

import { BadgeCheck, ExternalLink } from "lucide-react";
import { toSafeHttpUrl } from "@/features/profile/profileUtils.mjs";

/**
 * ProjectsCard — Grid of student projects with tags, verification
 * badge, safe clickable repository/live links, and hover lift.
 * Hidden completely when no valid projects exist.
 */
export default function ProjectsCard({ projects }) {
  const validProjects = Array.isArray(projects)
    ? projects.filter((project) => project && typeof project.title === "string" && project.title.trim())
    : [];

  if (validProjects.length === 0) return null;

  return (
    <section
      id="projects-card"
      className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8"
    >
      <h3 className="text-lg font-bold text-gray-900 mb-4">Projects</h3>

      <div className="grid gap-4 sm:grid-cols-2">
        {validProjects.map((project, index) => {
          const title = project.title.trim();
          const description = typeof project.description === "string" ? project.description.trim() : "";
          const tags = Array.isArray(project.tags)
            ? project.tags.map((tag) => String(tag || "").trim()).filter(Boolean)
            : [];
          const repoHref = toSafeHttpUrl(project.repoUrl);
          const liveHref = toSafeHttpUrl(project.liveUrl);

          return (
            <div
              key={project.id || `${title}-${index}`}
              className="group relative bg-gray-50 rounded-xl border border-gray-100 p-4 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
            >
              {/* Title Row */}
              <div className="flex items-start justify-between gap-2 mb-2">
                <h4 className="text-sm font-bold text-gray-900 leading-snug">
                  {title}
                </h4>
                {project.verified && (
                  <span className="text-[#4B9C93] shrink-0" title="Verified project">
                    <BadgeCheck className="w-4 h-4" />
                  </span>
                )}
              </div>

              {/* Description */}
              {description && (
                <p className="text-xs text-gray-500 leading-relaxed mb-3 line-clamp-2">
                  {description}
                </p>
              )}

              {/* Tags */}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E6F9F5] text-[#4B9C93]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Optional Repository / Live Links */}
              {(repoHref || liveHref) && (
                <div className="mt-3 flex flex-wrap items-center gap-3 pt-2 border-t border-gray-200/70">
                  {repoHref && (
                    <a
                      href={repoHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#3d867e] hover:underline"
                    >
                      <span>Repository</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {liveHref && (
                    <a
                      href={liveHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#3d867e] hover:underline"
                    >
                      <span>Live Demo</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
