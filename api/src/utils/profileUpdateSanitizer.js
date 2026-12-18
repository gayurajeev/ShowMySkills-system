const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const normalizeStringList = (value) => {
  if (Array.isArray(value)) {
    return value
      .filter((entry) => typeof entry === 'string')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  return [];
};

const arrayFieldAllowLists = {
  skills: new Set(['name', 'level']),
  primarySkills: null,
  interests: null,
  projects: new Set(['id', 'title', 'description', 'tags', 'repoUrl', 'liveUrl']),
  certifications: new Set(['name', 'issuingOrganization', 'validationDate']),
  achievements: new Set(['achievement', 'year']),
  metrics: new Set(['label', 'value', 'color']),
};

const objectFieldAllowLists = {
  companyProfile: new Set([
    'companyName', 'logo', 'tagline', 'aboutCompany', 'establishedYear',
    'industryType', 'companySize', 'website', 'linkedin', 'awards', 'certifications',
  ]),
  collegeProfile: new Set([
    'collegeName', 'aboutCollege', 'establishedYear', 'collegeType', 'pincode',
    'departments', 'courses', 'numberOfStudents', 'numberOfDepartments', 'placementRate',
    'studentsPlaced', 'companiesVisited', 'highestPackage', 'averagePackage',
    'internshipParticipation', 'website', 'linkedin',
  ]),
  notificationPreferences: new Set([
    'applicationUpdates', 'recruiterMessages', 'weeklyInternshipsDigest', 'marketingEmails',
  ]),
  privacyPreferences: new Set([
    'publicProfile',
    'showScoresToRecruiters',
    'allowDirectMessages',
    'showPhoneNumber',
    'showPhoneInPortfolio',
    'showResumeInPortfolio',
  ]),
};

const companyArrayAllowLists = {
  awards: new Set(['name', 'receivedYear', 'category']),
  certifications: new Set(['name', 'issuingBody', 'validationDate']),
};

const VALID_SKILL_LEVELS = new Set(['beginner', 'intermediate', 'advanced', 'expert']);

const sanitizeItems = (items, allowedFields) => {
  if (!Array.isArray(items)) return items;
  return items
    .filter(isPlainObject)
    .map((item) => Object.fromEntries(
      Object.entries(item)
        .filter(([field]) => allowedFields.has(field))
        .map(([field, value]) => {
          if (field === 'tags' && Array.isArray(value)) {
            return [field, value.filter((tag) => typeof tag === 'string')];
          }
          if (field === 'level' && allowedFields.has('name')) {
            const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
            return [field, VALID_SKILL_LEVELS.has(normalized) ? normalized : 'intermediate'];
          }
          return [field, value];
        })
    ));
};

/** Strip unapproved and trust-bearing nested profile values from user updates. */
export const sanitizeProfileUpdate = (data) => {
  if (!isPlainObject(data)) return data;
  const sanitized = { ...data };

  // Resume references are assigned only by the authenticated upload flow.
  delete sanitized.resumeUrl;
  delete sanitized.resumeFileId;

  for (const [field, allowedFields] of Object.entries(arrayFieldAllowLists)) {
    if (data[field] === undefined) continue;
    if (field === 'interests') {
      sanitized[field] = normalizeStringList(data[field]);
    } else if (field === 'primarySkills') {
      sanitized[field] = Array.isArray(data[field])
        ? data[field].filter((value) => typeof value === 'string')
        : data[field];
    } else {
      sanitized[field] = sanitizeItems(data[field], allowedFields);
    }
  }

  for (const [field, allowedFields] of Object.entries(objectFieldAllowLists)) {
    const value = data[field];
    if (!isPlainObject(value)) continue;
    sanitized[field] = Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => allowedFields.has(key))
        .map(([key, nestedValue]) => [
          key,
          field === 'companyProfile' && companyArrayAllowLists[key]
            ? sanitizeItems(nestedValue, companyArrayAllowLists[key])
            : ['departments', 'courses'].includes(key) && Array.isArray(nestedValue)
              ? nestedValue.filter((item) => typeof item === 'string')
              : nestedValue,
        ])
    );
  }

  return sanitized;
};
