const CANONICAL_ROLE_MAP = {
  student: 'Student',
  contributor: 'Contributor',
  promoter: 'Promoter',
  ambassador: 'Ambassador',
  maintainer: 'Maintainer',
  admin: 'Admin',
};

export const ROLE_METADATA = Object.freeze({
  Student: {
    description: 'Standard verified student member on ShowMySkills.',
    benefits: 'Access internships, showcase verified skills, and connect with peers and recruiters.',
  },
  Contributor: {
    description: 'Active open-source and platform contributor recognized by ShowMySkills.',
    benefits: 'Contributor badge on your profile and priority visibility in the community directory.',
  },
  Promoter: {
    description: 'Community growth and campus outreach promoter for ShowMySkills.',
    benefits: 'Promoter badge on your profile and access to campus event coordination.',
  },
  Ambassador: {
    description: 'Campus community and outreach lead representing ShowMySkills.',
    benefits: 'Ambassador badge, verified campus leadership status, and community spotlight.',
  },
  Maintainer: {
    description: 'Project and community maintainer helping guide ShowMySkills initiatives.',
    benefits: 'Maintainer badge and elevated community stewardship recognition.',
  },
  Admin: {
    description: 'Community administrator with elevated community stewardship recognition.',
    benefits: 'Admin community badge and platform stewardship tools.',
  },
});

/**
 * Normalizes stored or incoming role/tag strings without mutating the database value.
 * Treats Student and null/empty as the default Student category.
 */
export function normalizeRoleForNotification(rawRole) {
  if (rawRole === null || rawRole === undefined) {
    return 'Student';
  }
  const trimmed = String(rawRole).trim();
  if (!trimmed) {
    return 'Student';
  }
  const key = trimmed.toLowerCase();
  return CANONICAL_ROLE_MAP[key] || trimmed;
}

/**
 * Determines whether a role transition warrants an email notification.
 * - Returns changed: false if normalized roles match (e.g. "student" -> "Student" or casing).
 * - Returns eventType: "assigned" on first-time assignment from default Student/null to a special role.
 * - Returns eventType: "changed" when transitioning between distinct roles.
 */
export function classifyRoleChange(previousRawRole, nextRawRole) {
  const previousRole = normalizeRoleForNotification(previousRawRole);
  const newRole = normalizeRoleForNotification(nextRawRole);

  if (previousRole === newRole) {
    return {
      changed: false,
      eventType: null,
      previousRole,
      newRole,
    };
  }

  const isFirstAssignment =
    previousRawRole === null ||
    previousRawRole === undefined ||
    previousRole === 'Student';

  return {
    changed: true,
    eventType: isFirstAssignment ? 'assigned' : 'changed',
    previousRole,
    newRole,
  };
}
