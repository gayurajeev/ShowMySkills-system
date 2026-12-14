/**
 * Shared helpers for optional internship application end dates (applicationDeadline)
 * and automatic closure after the end date has passed.
 */

const ISO_DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function normalizeApplicationDeadline(rawValue) {
  if (rawValue === undefined) {
    return { provided: false, valid: true, value: undefined };
  }

  if (rawValue === null || rawValue === '') {
    return { provided: true, valid: true, value: null };
  }

  if (rawValue instanceof Date) {
    if (Number.isNaN(rawValue.getTime())) {
      return {
        provided: true,
        valid: false,
        message: 'Application end date must be a valid calendar date.',
      };
    }
    return { provided: true, valid: true, value: rawValue };
  }

  if (typeof rawValue !== 'string') {
    return {
      provided: true,
      valid: false,
      message: 'Application end date must be a valid calendar date.',
    };
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { provided: true, valid: true, value: null };
  }

  const dateOnlyMatch = trimmed.match(ISO_DATE_ONLY_PATTERN);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);

    const utcCheck = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
    if (
      Number.isNaN(utcCheck.getTime()) ||
      utcCheck.getUTCFullYear() !== year ||
      utcCheck.getUTCMonth() !== month - 1 ||
      utcCheck.getUTCDate() !== day
    ) {
      return {
        provided: true,
        valid: false,
        message: 'Application end date must be a valid calendar date.',
      };
    }

    return { provided: true, valid: true, value: utcCheck };
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return {
      provided: true,
      valid: false,
      message: 'Application end date must be a valid calendar date.',
    };
  }

  return { provided: true, valid: true, value: parsed };
}

export function isInternshipDeadlinePassed(internship, referenceDate = new Date()) {
  if (!internship || !internship.applicationDeadline) {
    return false;
  }

  const deadline = new Date(internship.applicationDeadline);
  if (Number.isNaN(deadline.getTime())) {
    return false;
  }

  const now = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  return deadline.getTime() < now.getTime();
}

export function resolveEffectiveInternshipStatus(internship, referenceDate = new Date()) {
  if (!internship) return 'active';
  const currentStatus = internship.status || 'active';
  if (currentStatus !== 'active') {
    return currentStatus;
  }
  if (isInternshipDeadlinePassed(internship, referenceDate)) {
    return 'closed';
  }
  return currentStatus;
}

export function applyEffectiveInternshipStatus(internship, referenceDate = new Date()) {
  if (!internship) return internship;
  const plain = typeof internship.toObject === 'function' ? internship.toObject() : { ...internship };
  const deadlinePassed = isInternshipDeadlinePassed(plain, referenceDate);

  const next = {
    ...plain,
    isDeadlineExpired: deadlinePassed,
  };
  if (deadlinePassed && (plain.status === undefined || plain.status === 'active')) {
    next.status = 'closed';
  }
  return next;
}
