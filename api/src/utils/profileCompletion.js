const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const hasItems = (value, predicate = (item) => Boolean(item)) =>
  Array.isArray(value) && value.some(predicate);
const hasNamedItem = (value, field) => hasItems(value, (item) => hasText(item?.[field]));
const hasResume = (profile = {}) =>
  hasText(profile.resumeUrl) || hasText(profile.resumeFileId);
const hasVerifiedProfilePhoto = (profile = {}) =>
  hasText(profile.profileIcon) && profile.profilePhotoFaceVerified !== false;

const weightedCompletion = (criteria) => {
  const total = criteria.reduce((score, [weight, complete]) => score + (complete ? weight : 0), 0);
  return Math.max(0, Math.min(100, Math.round(total)));
};

/**
 * Return student profile criteria labels that are currently missing for 100% completion.
 * Optional fields (bio, interests, skills, projects, certifications, achievements,
 * openToWorkMessage, portfolioUrl, githubUrl, linkedinUrl) do not prevent a student from reaching 100%.
 */
export function getMissingStudentProfileFields(profile = {}) {
  const missing = [];
  const requireField = (isComplete, label) => {
    if (!isComplete) missing.push(label);
  };

  requireField(hasText(profile.name), 'Full name');
  requireField(hasText(profile.username), 'Username');
  requireField(hasText(profile.headline), 'Professional headline');
  requireField(hasText(profile.email), 'Email address');
  requireField(hasText(profile.phone), 'Phone number');
  requireField(hasText(profile.location), 'Location');
  requireField(hasText(profile.college), 'College or university');
  requireField(hasText(profile.course), 'Course');
  requireField(hasText(profile.branch), 'Branch');
  requireField(Number(profile.graduationYear) > 0, 'Graduation year');
  requireField(hasText(profile.experienceLevel), 'Experience level');
  requireField(hasVerifiedProfilePhoto(profile), 'Profile photo');
  requireField(hasResume(profile), 'Resume');

  return missing;
}

/**
 * Return company profile criteria labels that are currently missing for 100% completion.
 * Core 8 fields: Company Name, Tagline / Mission, Location, Website,
 * Recruitment Email, Contact Phone, About Company, and Logo.
 */
export function getMissingCompanyProfileFields(profile = {}) {
  const company = profile.companyProfile || {};
  const missing = [];
  const requireField = (isComplete, label) => {
    if (!isComplete) missing.push(label);
  };

  requireField(hasText(company.companyName) || hasText(profile.name), 'Company Name');
  requireField(hasText(company.tagline), 'Tagline / Mission');
  requireField(hasText(profile.location), 'Location');
  requireField(hasText(company.website), 'Website');
  requireField(hasText(profile.email), 'Recruitment Email');
  requireField(hasText(profile.phone), 'Contact Phone');
  requireField(hasText(company.aboutCompany), 'About Company');
  requireField(hasText(company.logo) || hasText(profile.profileIcon), 'Logo');

  return missing;
}

/** Calculate a whole-profile completion score using the user's applicable profile fields. */
export const calculateProfileCompletion = (profile = {}) => {
  const role = String(profile.role || 'student').toLowerCase();

  // Company and college accounts use the fields relevant to their profile types.
  if (role === 'company') {
    const company = profile.companyProfile || {};
    return weightedCompletion([
      [15, hasText(company.companyName) || hasText(profile.name)],
      [10, hasText(company.tagline)],
      [10, hasText(profile.location)],
      [10, hasText(company.website)],
      [10, hasText(profile.email)],
      [10, hasText(profile.phone)],
      [20, hasText(company.aboutCompany)],
      [15, hasText(company.logo) || hasText(profile.profileIcon)],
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
    [5, hasText(profile.username)],
    [10, hasText(profile.headline)],
    [5, hasText(profile.email)],
    [5, hasText(profile.phone)],
    [5, hasText(profile.location)],
    [10, hasText(profile.college)],
    [5, hasText(profile.course)],
    [5, hasText(profile.branch)],
    [5, Number(profile.graduationYear) > 0],
    [5, hasText(profile.experienceLevel)],
    [15, hasVerifiedProfilePhoto(profile)],
    [15, hasResume(profile)],
  ]);
};

export async function syncStudentCompletionScores(UserModel) {
  const students = await UserModel.find({ role: 'student' })
    .select(
      'role name username headline email phone location college course branch graduationYear experienceLevel profileIcon profilePhotoFaceVerified resumeUrl resumeFileId completionPercentage'
    )
    .lean();
  const updates = [];
  for (const student of students) {
    const score = calculateProfileCompletion(student);
    if (Number(student.completionPercentage) !== score) {
      updates.push({
        updateOne: {
          filter: { _id: student._id },
          update: { $set: { completionPercentage: score } },
        },
      });
    }
  }
  if (updates.length > 0 && typeof UserModel.bulkWrite === 'function') {
    await UserModel.bulkWrite(updates);
  }
  return updates.length;
}

export async function syncCompanyCompletionScores(UserModel) {
  const companies = await UserModel.find({ role: 'company' })
    .select('role name email phone location profileIcon companyProfile completionPercentage')
    .lean();
  const updates = [];
  for (const company of companies) {
    const score = calculateProfileCompletion(company);
    if (Number(company.completionPercentage) !== score) {
      updates.push({
        updateOne: {
          filter: { _id: company._id },
          update: { $set: { completionPercentage: score } },
        },
      });
    }
  }
  if (updates.length > 0 && typeof UserModel.bulkWrite === 'function') {
    await UserModel.bulkWrite(updates);
  }
  return updates.length;
}
