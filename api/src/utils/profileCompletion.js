import { isPdfResumeCandidate } from './applicationQuestions.js';

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const hasItems = (value, predicate = (item) => Boolean(item)) =>
  Array.isArray(value) && value.some(predicate);
const hasNamedItem = (value, field) => hasItems(value, (item) => hasText(item?.[field]));
const hasValidPdfResume = (profile = {}) => isPdfResumeCandidate(profile.resumeUrl);

const weightedCompletion = (criteria) => {
  const total = criteria.reduce((score, [weight, complete]) => score + (complete ? weight : 0), 0);
  return Math.max(0, Math.min(100, Math.round(total)));
};

/**
 * Return student profile criteria labels that are currently missing for 100% completion.
 * Optional fields (projects, certifications, achievements, bio, openToWorkMessage,
 * portfolioUrl, githubUrl, linkedinUrl, interests) do not prevent a student from reaching 100%.
 * At least one skill and a valid PDF resume are required.
 */
export function getMissingStudentProfileFields(profile = {}) {
  const missing = [];
  const requireField = (isComplete, label) => {
    if (!isComplete) missing.push(label);
  };

  requireField(hasText(profile.name), 'Full name');
  requireField(hasText(profile.headline), 'Professional headline');
  requireField(hasText(profile.location), 'Location');
  requireField(hasText(profile.profileIcon), 'Profile photo');
  requireField(hasText(profile.college), 'College or university');
  requireField(hasText(profile.course), 'Course');
  requireField(hasText(profile.branch), 'Branch');
  requireField(Number(profile.graduationYear) > 0, 'Graduation year');
  requireField(
    hasNamedItem(profile.skills, 'name') || hasItems(profile.primarySkills, hasText),
    'At least one skill'
  );
  requireField(hasValidPdfResume(profile), 'Resume');

  return missing;
}

/** Calculate a whole-profile completion score using the user's applicable profile fields. */
export const calculateProfileCompletion = (profile = {}) => {
  const role = String(profile.role || 'student').toLowerCase();

  // Company and college accounts use the fields relevant to their profile types.
  if (role === 'company') {
    const company = profile.companyProfile || {};
    return weightedCompletion([
      [10, hasText(profile.name)],
      [10, hasText(company.companyName)],
      [10, hasText(company.tagline)],
      [20, hasText(company.aboutCompany)],
      [5, hasText(profile.location)],
      [5, hasText(company.logo)],
      [5, Number(company.establishedYear) > 0],
      [10, hasText(company.industryType)],
      [10, hasText(company.companySize)],
      [5, hasText(company.website)],
      [5, hasText(company.linkedin)],
      [5, hasNamedItem(company.awards, 'name') || hasNamedItem(company.certifications, 'name')],
    ]);
  }

  if (role === 'college') {
    const college = profile.collegeProfile || {};
    return weightedCompletion([
      [10, hasText(profile.name)],
      [10, hasText(college.collegeName)],
      [15, hasText(college.aboutCollege)],
      [5, hasText(profile.profileIcon)],
      [5, hasText(profile.location)],
      [5, Number(college.establishedYear) > 0],
      [10, hasText(college.collegeType)],
      [5, hasText(college.pincode)],
      [10, hasItems(college.departments, hasText)],
      [10, hasItems(college.courses, hasText)],
      [5, hasText(college.website)],
      [5, hasText(college.linkedin)],
      [5, Number(college.numberOfStudents) > 0],
    ]);
  }

  return weightedCompletion([
    [10, hasText(profile.name)],
    [10, hasText(profile.headline)],
    [5, hasText(profile.location)],
    [5, hasText(profile.profileIcon)],
    [10, hasText(profile.college)],
    [5, hasText(profile.course)],
    [5, hasText(profile.branch)],
    [5, Number(profile.graduationYear) > 0],
    [20, hasNamedItem(profile.skills, 'name') || hasItems(profile.primarySkills, hasText)],
    [25, hasValidPdfResume(profile)],
  ]);
};
