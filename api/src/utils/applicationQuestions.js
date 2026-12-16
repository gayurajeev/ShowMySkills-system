import crypto from 'node:crypto';
import path from 'node:path';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RESUME_MIME_TYPE = 'application/pdf';

export const APPLICATION_QUESTION_TYPES = [
  'short_text',
  'long_text',
  'yes_no',
  'multiple_choice',
];

export const MAX_QUESTIONS_PER_POSTING = 20;
export const MAX_OPTIONS_PER_QUESTION = 10;

function createValidationError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function extractExtension(value = '') {
  const clean = String(value || '').split('?')[0].split('#')[0].trim();
  if (!clean) return '';
  const base = clean.split('/').pop() || clean;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx).toLowerCase();
}

export function isPdfResumeCandidate(url, originalName = '') {
  const trimmedUrl = String(url || '').trim();
  if (!trimmedUrl || /\s/.test(trimmedUrl)) {
    return false;
  }

  const nameExt = extractExtension(originalName);
  if (nameExt) {
    return nameExt === '.pdf';
  }

  const isRootRelative = trimmedUrl.startsWith('/') && !trimmedUrl.startsWith('//');
  const isUploadsRelative = trimmedUrl.startsWith('uploads/');
  let isHttpUrl = false;
  if (!isRootRelative && !isUploadsRelative) {
    try {
      const parsed = new URL(trimmedUrl);
      isHttpUrl =
        ['http:', 'https:'].includes(parsed.protocol) &&
        Boolean(parsed.hostname) &&
        (parsed.hostname.includes('.') || parsed.hostname.toLowerCase() === 'localhost');
    } catch {
      return false;
    }
  }

  if (!isRootRelative && !isUploadsRelative && !isHttpUrl) {
    return false;
  }

  const urlExt = extractExtension(trimmedUrl);
  if (urlExt) {
    return urlExt === '.pdf';
  }

  return true;
}

/**
 * Validates uploaded resume file metadata on the server:
 * requires .pdf extension, application/pdf MIME type, non-empty <= 5 MB size,
 * and valid %PDF header when file buffer is present.
 */
export function validateResumeUploadMetadata(file) {
  if (!file || typeof file !== 'object') {
    return { isValid: false, error: 'No resume document uploaded.' };
  }

  const fileName = String(file.originalname || file.filename || '').trim();
  const ext = path.extname(fileName).toLowerCase();
  const mime = String(file.mimetype || '').trim().toLowerCase();

  if (ext !== '.pdf' || mime !== ALLOWED_RESUME_MIME_TYPE) {
    return {
      isValid: false,
      error: 'Invalid resume format. Only PDF files (.pdf) are allowed.',
    };
  }

  if (typeof file.size === 'number') {
    if (file.size <= 0) {
      return {
        isValid: false,
        error: 'Uploaded resume file is empty.',
      };
    }
    if (file.size > MAX_RESUME_BYTES) {
      return {
        isValid: false,
        error: 'Resume file size must be 5 MB or smaller.',
      };
    }
  }

  if (Buffer.isBuffer(file.buffer)) {
    if (file.buffer.length === 0) {
      return {
        isValid: false,
        error: 'Uploaded resume file is empty.',
      };
    }
    const header = file.buffer.subarray(0, 4).toString('ascii');
    if (header !== '%PDF') {
      return {
        isValid: false,
        error: 'Invalid PDF file content. Please upload a valid PDF document.',
      };
    }
  }

  return { isValid: true, error: '' };
}

/**
 * Validates optional profile links (GitHub, LinkedIn, Portfolio).
 * Blank values are omitted (returns undefined); non-empty values must be valid http/https URLs.
 */
export function normalizeAndValidateOptionalUrl(rawValue, label = 'URL') {
  if (rawValue === undefined || rawValue === null) {
    return { isValid: true, value: undefined };
  }
  const trimmed = String(rawValue).trim();
  if (!trimmed) {
    return { isValid: true, value: undefined };
  }

  try {
    const parsed = new URL(trimmed);
    const protocolOk = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const hostOk =
      Boolean(parsed.hostname) &&
      (parsed.hostname.includes('.') || parsed.hostname.toLowerCase() === 'localhost');

    if (!protocolOk || !hostOk) {
      throw new Error('Invalid URL');
    }
    return { isValid: true, value: trimmed };
  } catch {
    return {
      isValid: false,
      value: undefined,
      error: `Please enter a valid ${label} starting with http:// or https://.`,
    };
  }
}

export function generateQuestionId() {
  return `q_${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Validates and normalizes an array of application questions for either
 * company defaults or a specific internship posting.
 */
export function normalizeAndValidateQuestions(rawQuestions) {
  if (rawQuestions === undefined || rawQuestions === null) {
    return [];
  }
  if (!Array.isArray(rawQuestions)) {
    throw createValidationError('applicationQuestions must be an array');
  }
  if (rawQuestions.length > MAX_QUESTIONS_PER_POSTING) {
    throw createValidationError(
      `A maximum of ${MAX_QUESTIONS_PER_POSTING} application questions is allowed`
    );
  }

  const seenIds = new Set();

  return rawQuestions.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw createValidationError(`Question #${idx + 1} is invalid`);
    }

    const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
    if (!prompt) {
      throw createValidationError(`Question #${idx + 1} requires a prompt`);
    }
    if (prompt.length > 300) {
      throw createValidationError(
        `Question #${idx + 1} prompt cannot exceed 300 characters`
      );
    }

    const type = String(item.type || '').trim();
    if (!APPLICATION_QUESTION_TYPES.includes(type)) {
      throw createValidationError(
        `Question #${idx + 1} type must be one of: ${APPLICATION_QUESTION_TYPES.join(', ')}`
      );
    }

    const rawId =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : generateQuestionId();

    if (seenIds.has(rawId)) {
      throw createValidationError(`Duplicate question id "${rawId}"`);
    }
    seenIds.add(rawId);

    const required = Boolean(item.required);

    let options = [];
    if (type === 'multiple_choice') {
      if (!Array.isArray(item.options)) {
        throw createValidationError(
          `Multiple-choice question "${prompt}" must provide an options array`
        );
      }
      const cleaned = [];
      const seenOpts = new Set();
      for (const opt of item.options) {
        const text = typeof opt === 'string' ? opt.trim() : '';
        if (!text) continue;
        if (text.length > 150) {
          throw createValidationError(
            `Option "${text.slice(0, 30)}..." cannot exceed 150 characters`
          );
        }
        const key = text.toLowerCase();
        if (!seenOpts.has(key)) {
          seenOpts.add(key);
          cleaned.push(text);
        }
      }
      if (cleaned.length < 2) {
        throw createValidationError(
          `Multiple-choice question "${prompt}" must have at least 2 distinct options`
        );
      }
      if (cleaned.length > MAX_OPTIONS_PER_QUESTION) {
        throw createValidationError(
          `Multiple-choice question "${prompt}" cannot exceed ${MAX_OPTIONS_PER_QUESTION} options`
        );
      }
      options = cleaned;
    }

    return {
      id: rawId,
      prompt,
      type,
      required,
      options,
      order: idx,
    };
  });
}

/**
 * Deep-clones question definitions so mutating company defaults or postings
 * never mutates existing snapshots.
 */
export function cloneQuestionList(questions = []) {
  if (!Array.isArray(questions)) return [];
  return questions.map((q, idx) => ({
    id: String(q.id || generateQuestionId()),
    prompt: String(q.prompt || ''),
    type: String(q.type || 'short_text'),
    required: Boolean(q.required),
    options: Array.isArray(q.options) ? [...q.options] : [],
    order: typeof q.order === 'number' ? q.order : idx,
  }));
}

/**
 * Validates submitted student answers against the posting's configured questions
 * and produces immutable questionSnapshots + normalized answers for persistence.
 */
export function validateAndSnapshotSubmission(postingQuestions = [], rawAnswers = []) {
  const questionSnapshots = cloneQuestionList(postingQuestions);
  const questionMap = new Map(questionSnapshots.map((q) => [q.id, q]));

  if (rawAnswers !== undefined && rawAnswers !== null && !Array.isArray(rawAnswers)) {
    throw createValidationError('answers must be an array');
  }

  const submittedList = Array.isArray(rawAnswers) ? rawAnswers : [];
  const answerByQuestionId = new Map();

  for (const entry of submittedList) {
    if (!entry || typeof entry !== 'object') {
      throw createValidationError('Each answer entry must be an object');
    }

    const questionId = typeof entry.questionId === 'string' ? entry.questionId.trim() : '';
    if (!questionId || !questionMap.has(questionId)) {
      throw createValidationError(`Invalid or unknown questionId "${questionId || 'empty'}"`);
    }

    if (answerByQuestionId.has(questionId)) {
      throw createValidationError(`Duplicate answer submitted for question "${questionId}"`);
    }

    const question = questionMap.get(questionId);
    const rawVal = entry.answer;
    const trimmedVal =
      rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();

    if (!trimmedVal) {
      answerByQuestionId.set(questionId, '');
      continue;
    }

    if (question.type === 'short_text') {
      if (trimmedVal.length > 500) {
        throw createValidationError(
          `Answer for "${question.prompt}" cannot exceed 500 characters`
        );
      }
      answerByQuestionId.set(questionId, trimmedVal);
    } else if (question.type === 'long_text') {
      if (trimmedVal.length > 4000) {
        throw createValidationError(
          `Answer for "${question.prompt}" cannot exceed 4000 characters`
        );
      }
      answerByQuestionId.set(questionId, trimmedVal);
    } else if (question.type === 'yes_no') {
      const lower = trimmedVal.toLowerCase();
      if (!['yes', 'no'].includes(lower)) {
        throw createValidationError(
          `Answer for "${question.prompt}" must be either "yes" or "no"`
        );
      }
      answerByQuestionId.set(questionId, lower);
    } else if (question.type === 'multiple_choice') {
      if (!question.options.includes(trimmedVal)) {
        throw createValidationError(
          `Selected option for "${question.prompt}" is not a valid choice`
        );
      }
      answerByQuestionId.set(questionId, trimmedVal);
    }
  }

  // Ensure every required question has a valid non-empty answer
  const missingRequired = questionSnapshots.filter((q) => {
    if (!q.required) return false;
    const ans = answerByQuestionId.get(q.id);
    return !ans || !String(ans).trim();
  });

  if (missingRequired.length > 0) {
    throw createValidationError(
      `Please answer required question: "${missingRequired[0].prompt}"`
    );
  }

  const normalizedAnswers = questionSnapshots
    .filter((q) => {
      const val = answerByQuestionId.get(q.id);
      return val !== undefined && val !== '';
    })
    .map((q) => ({
      questionId: q.id,
      questionPrompt: q.prompt,
      questionType: q.type,
      answer: answerByQuestionId.get(q.id),
    }));

  return {
    questionSnapshots,
    answers: normalizedAnswers,
  };
}

/**
 * Validates that a resume URL belongs to the applying student (either saved profile
 * resume or an application resume uploaded by this student), uses a safe URL scheme,
 * and is a PDF file (legacy non-PDF files cannot be selected for new applications).
 */
export function validateStudentResumeAccess(student, requestedResumeUrl) {
  if (!requestedResumeUrl || !String(requestedResumeUrl).trim()) {
    return '';
  }

  const cleanUrl = String(requestedResumeUrl).trim();
  const isSafeScheme =
    cleanUrl.startsWith('/uploads/') ||
    /^https?:\/\//i.test(cleanUrl);

  if (!isSafeScheme) {
    throw createValidationError('Invalid resume URL format');
  }

  const matchesProfileResume = Boolean(student?.resumeUrl && student.resumeUrl === cleanUrl);
  const matchedAppResume = Array.isArray(student?.applicationResumes)
    ? student.applicationResumes.find((entry) => entry?.url === cleanUrl)
    : null;

  if (!matchesProfileResume && !matchedAppResume) {
    throw createValidationError(
      'Forbidden: Selected resume does not belong to your account',
      403
    );
  }

  if (!isPdfResumeCandidate(cleanUrl, matchedAppResume?.originalName || '')) {
    throw createValidationError(
      'Only PDF resumes can be selected for new applications. Please upload a PDF resume.',
      400
    );
  }

  return cleanUrl;
}
