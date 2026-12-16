"use client";

import {
  Award,
  Code2,
  Crown,
  GraduationCap,
  Megaphone,
  ShieldCheck,
  Wrench,
} from "lucide-react";

/**
 * Supported student community tags:
 * - Student: Default student status (hidden in UI).
 * - Contributor, Promoter, Ambassador, Maintainer, Admin: Visible community badges.
 */
export const STUDENT_ROLE_TAGS = {
  Student: {
    label: "Student",
    icon: GraduationCap,
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
    dot: "bg-slate-500",
    ring: "ring-slate-500/20",
    desc: "Standard verified student member",
  },
  Contributor: {
    label: "Contributor",
    icon: Code2,
    bg: "bg-teal-50",
    text: "text-teal-800",
    border: "border-teal-200",
    dot: "bg-teal-500",
    ring: "ring-teal-500/20",
    desc: "Active open-source & platform contributor",
  },
  Promoter: {
    label: "Promoter",
    icon: Megaphone,
    bg: "bg-sky-50",
    text: "text-sky-800",
    border: "border-sky-200",
    dot: "bg-sky-500",
    ring: "ring-sky-500/20",
    desc: "Community growth & event promoter",
  },
  Ambassador: {
    label: "Ambassador",
    icon: Crown,
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
    dot: "bg-amber-500",
    ring: "ring-amber-500/20",
    desc: "Campus community & outreach lead",
  },
  Maintainer: {
    label: "Maintainer",
    icon: Wrench,
    bg: "bg-indigo-50",
    text: "text-indigo-800",
    border: "border-indigo-200",
    dot: "bg-indigo-500",
    ring: "ring-indigo-500/20",
    desc: "Project & community maintainer",
  },
  Admin: {
    label: "Admin",
    icon: ShieldCheck,
    bg: "bg-purple-50",
    text: "text-purple-800",
    border: "border-purple-200",
    dot: "bg-purple-500",
    ring: "ring-purple-500/20",
    desc: "Community administrator",
  },
};

const CANONICAL_TAG_MAP = {
  student: "Student",
  contributor: "Contributor",
  promoter: "Promoter",
  ambassador: "Ambassador",
  maintainer: "Maintainer",
  admin: "Admin",
};

/**
 * Normalizes stored or legacy community tags to the canonical set.
 */
export function resolveStudentRoleTag(tag) {
  const normalized = String(tag || "").trim().toLowerCase();
  return CANONICAL_TAG_MAP[normalized] || "Student";
}

export default function StudentRoleTag({
  tag,
  size = "sm",
  showIcon = true,
  className = "",
}) {
  if (!tag) return null;

  const resolved = resolveStudentRoleTag(tag);
  if (resolved === "Student") return null;

  const config = STUDENT_ROLE_TAGS[resolved];

  const Icon = config.icon;

  const sizeClasses = {
    xs: "px-1.5 py-0.2 text-[9px] gap-1",
    sm: "px-2 py-0.5 text-[10px] gap-1",
    md: "px-2.5 py-1 text-xs gap-1.5",
    lg: "px-3 py-1.5 text-sm gap-2",
  };

  const iconSizes = {
    xs: "w-2.5 h-2.5",
    sm: "w-3 h-3",
    md: "w-3.5 h-3.5",
    lg: "w-4 h-4",
  };

  return (
    <span
      title={`Community Honor: ${config.label} — ${config.desc}`}
      className={`inline-flex items-center font-bold tracking-tight rounded-full border shadow-2xs transition-all ${
        config.bg
      } ${config.text} ${config.border} ${sizeClasses[size] || sizeClasses.sm} ${className}`}
    >
      {showIcon && <Icon className={`${iconSizes[size] || iconSizes.sm} shrink-0`} />}
      <span>{config.label}</span>
    </span>
  );
}
