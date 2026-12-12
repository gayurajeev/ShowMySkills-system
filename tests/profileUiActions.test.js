import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  DEFAULT_PHONE_COUNTRY_CODE,
  PHONE_COUNTRY_CODES,
  PHONE_COUNTRY_PLACEHOLDER,
  getCompletionBannerState,
  formatProfileData,
  getMissingStudentProfileFields,
  parseProfilePhone,
  triggerCompletionAction,
  validateAndFormatProfilePhone,
} from "../web/src/features/profile/profileUtils.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("profile page navigates edit, upload resume, and completion actions to /settings without popup editor", async () => {
  const page = await read("../web/src/app/profile/page.jsx");
  const header = await read("../web/src/features/profile/ProfileHeader.jsx");
  const banner = await read("../web/src/features/profile/CompletionBanner.jsx");

  assert.match(page, /useRouter/);
  assert.match(page, /router\.push\("\/settings"\)/);
  assert.match(page, /const goToProfileSettings = useCallback\(\(\) =>/);
  assert.match(page, /onEdit=\{goToProfileSettings\}/);
  assert.match(page, /onUploadResume=\{goToProfileSettings\}/);
  assert.match(page, /onDownloadResume=\{downloadResume\}/);
  assert.match(page, /onComplete=\{goToProfileSettings\}/);
  assert.doesNotMatch(page, /ProfileEditor/);
  assert.doesNotMatch(page, /editorOpen/);
  assert.doesNotMatch(page, /uploadAvatar|onAvatarFile/);
  assert.match(header, /onClick=\{onEdit\}/);
  assert.match(header, /onClick=\{onDownloadResume\}/);
  assert.match(header, /data\.resumeUrl \? \(/);
  assert.match(header, /data\.profileIcon/);
  assert.match(header, /data\.name/);
  assert.match(header, /data\.email/);
  assert.match(header, /<StudentRoleTag tag=\{data\.role\} \/>/);
  assert.match(header, /data\.college/);
  assert.match(header, /data\.location/);
  assert.doesNotMatch(header, /data\.headline|data\.openToWorkMessage|primarySkills/);
  assert.doesNotMatch(header, /Camera|Change profile picture|type="file"|onAvatarFile/);
  assert.match(page, /<SkillsCard skills=\{data\.skillsList\} \/>/);
  assert.match(banner, /onClick=\{handleComplete\}/);
  assert.match(banner, /triggerCompletionAction\(onComplete\)/);
  assert.match(banner, /getCompletionBannerState\(percentage, missingFields\)/);
  assert.match(banner, /hidden=\{!visible\}/);
  assert.match(banner, /aria-hidden=\{!visible\}/);
  assert.match(banner, /visible \? "flex" : "hidden"/);
  assert.match(banner, /\{safePercentage\}% Profile Complete/);
  assert.match(banner, /Missing: \{missingFields\.join\(", "\)\}/);
  assert.doesNotMatch(banner, /Still needed:/);
  assert.doesNotMatch(banner, /profile-editor-dialog/);
});

test("student Settings camera opens avatar picker and saves the returned profile icon", async () => {
  const settings = await read("../web/src/app/settings/page.jsx");
  const config = await read("../web/src/features/settings/roleSettingsConfig.mjs");
  assert.match(settings, /const avatarInput = useRef\(null\)/);
  assert.match(settings, /ref=\{avatarInput\} type="file" accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(settings, /onClick=\{\(\) => avatarInput\.current\?\.click\(\)\}/);
  assert.match(settings, /onChange=\{handleAvatarUpload\}/);
  assert.match(settings, /uploadService\.uploadAvatar\(file\)/);
  assert.match(settings, /setProfileIcon\(avatarUrl\)/);
  assert.match(settings, /setProfileIcon\(user\.profileIcon \|\| user\.avatarUrl \|\| ""\)/);
  assert.match(settings, /mapUserToSettingsProfile\(user, parsedPhone\)/);
  assert.match(config, /profileIcon: user\.profileIcon \|\| user\.avatarUrl/);
});

test("profile view model maps API fields to the header display contract", () => {
  const view = formatProfileData({
    name: "Asha",
    email: "asha@example.com",
    roleTag: "Contributor",
    emailVerified: true,
    headline: "Frontend Engineer",
    profileIcon: "/uploads/avatars/asha.png",
    resumeUrl: "https://storage.example/resume",
  });
  assert.deepEqual(
    { name: view.name, email: view.email, role: view.role, isVerified: view.isVerified, headline: view.headline, profileIcon: view.profileIcon, resumeUrl: view.resumeUrl },
    { name: "Asha", email: "asha@example.com", role: "Contributor", isVerified: true, headline: "Frontend Engineer", profileIcon: "/uploads/avatars/asha.png", resumeUrl: "https://storage.example/resume" }
  );
});

test("completion banner is visible and displays 90 percent", () => {
  const state = getCompletionBannerState(90);
  assert.deepEqual(state, { percentage: 90, visible: true });
});

test("completion banner remains visible for every incomplete percentage", () => {
  for (const percentage of [0, 1, 50, 99]) {
    assert.equal(getCompletionBannerState(percentage).visible, true, `${percentage}% should be visible`);
  }
});

test("completion banner is hidden at 100 percent even if missing fields are reported", () => {
  assert.deepEqual(getCompletionBannerState(100), { percentage: 100, visible: false });
  assert.deepEqual(getCompletionBannerState(100, ["Resume"]), { percentage: 100, visible: false });
  assert.deepEqual(getCompletionBannerState(99, ["Resume"]), { percentage: 99, visible: true });
});

test("clicking the completion action invokes the settings-navigation callback", async () => {
  const page = await read("../web/src/app/profile/page.jsx");
  const banner = await read("../web/src/features/profile/CompletionBanner.jsx");
  let navigatedToSettings = false;
  const goToProfileSettings = () => { navigatedToSettings = true; };

  triggerCompletionAction(goToProfileSettings);

  assert.equal(navigatedToSettings, true);
  assert.match(page, /onComplete=\{goToProfileSettings\}/);
  assert.match(banner, /onClick=\{handleComplete\}/);
});

test("completion helper reports fields missing under the backend student policy", () => {
  const missing = getMissingStudentProfileFields({ name: "Student", headline: "Engineer" });
  assert.deepEqual(missing, [
    "Location",
    "Profile photo",
    "College or university",
    "Course",
    "Branch",
    "Graduation year",
    "At least one skill",
    "Resume",
  ]);

  const missingOnlySkill = getMissingStudentProfileFields({
    name: "Student",
    headline: "Engineer",
    location: "City",
    profileIcon: "/avatar.png",
    college: "College",
    course: "BSc",
    branch: "CS",
    graduationYear: 2027,
    skills: [],
    resumeUrl: "/uploads/resumes/student.pdf",
  });
  assert.deepEqual(missingOnlySkill, ["At least one skill"]);

  const missingNonPdfResume = getMissingStudentProfileFields({
    name: "Student",
    headline: "Engineer",
    location: "City",
    profileIcon: "/avatar.png",
    college: "College",
    course: "BSc",
    branch: "CS",
    graduationYear: 2027,
    skills: [{ name: "JavaScript" }],
    resumeUrl: "/uploads/resumes/legacy-resume.docx",
  });
  assert.deepEqual(missingNonPdfResume, ["Resume"]);

  // Projects, certifications, achievements, and optional profile fields (bio, openToWorkMessage, portfolioUrl, githubUrl, linkedinUrl, interests) are not required for 100%
  const complete = getMissingStudentProfileFields({
    name: "Student",
    headline: "Engineer",
    location: "City",
    profileIcon: "/avatar.png",
    college: "College",
    course: "BSc",
    branch: "CS",
    graduationYear: 2027,
    skills: [{ name: "JavaScript" }],
    resumeUrl: "/uploads/resumes/student.pdf",
  });
  assert.deepEqual(complete, []);
});

test("student profile phone helpers default to +91, sort countries alphabetically, preserve numbers, and enforce country code", () => {
  assert.equal(DEFAULT_PHONE_COUNTRY_CODE, "+91");
  assert.equal(PHONE_COUNTRY_PLACEHOLDER, "Select country");
  assert.ok(PHONE_COUNTRY_CODES.length >= 25, "expected a broad list of common countries");

  const countryNames = PHONE_COUNTRY_CODES.map((item) => item.country);
  const sortedNames = [...countryNames].sort((a, b) => a.localeCompare(b, "en"));
  assert.deepEqual(countryNames, sortedNames);
  assert.ok(
    PHONE_COUNTRY_CODES.some((item) => item.code === "+91" && item.country === "India"),
    "expected India (+91) in country list"
  );
  assert.equal(
    new Set(PHONE_COUNTRY_CODES.map((item) => item.code)).size,
    PHONE_COUNTRY_CODES.length,
    "expected unique calling codes in selector"
  );

  // Empty phone defaults country code to +91 and stays optional on save
  assert.deepEqual(parseProfilePhone(""), { countryCode: "+91", phoneNumber: "" });
  assert.deepEqual(validateAndFormatProfilePhone("", ""), {
    isValid: true,
    value: "",
    error: "",
  });
  assert.deepEqual(validateAndFormatProfilePhone("+91", "   "), {
    isValid: true,
    value: "",
    error: "",
  });

  // Preserve saved phone numbers across +91, other known codes, custom codes, and legacy local numbers
  assert.deepEqual(parseProfilePhone("+91 9876543210"), {
    countryCode: "+91",
    phoneNumber: "9876543210",
  });
  assert.deepEqual(parseProfilePhone("+919876543210"), {
    countryCode: "+91",
    phoneNumber: "9876543210",
  });
  assert.deepEqual(parseProfilePhone("+44 7700 900077"), {
    countryCode: "+44",
    phoneNumber: "7700 900077",
  });
  assert.deepEqual(parseProfilePhone("+971 50 123 4567"), {
    countryCode: "+971",
    phoneNumber: "50 123 4567",
  });
  assert.deepEqual(parseProfilePhone("+380 50 123 4567"), {
    countryCode: "+380",
    phoneNumber: "50 123 4567",
  });
  assert.deepEqual(parseProfilePhone("9876543210"), {
    countryCode: "+91",
    phoneNumber: "9876543210",
  });

  // Non-empty phone requires a non-empty country code
  const missingCode = validateAndFormatProfilePhone("", "9876543210");
  assert.equal(missingCode.isValid, false);
  assert.equal(missingCode.value, "");
  assert.match(missingCode.error, /country calling code/i);

  // Saves selected calling code + number cleanly
  assert.deepEqual(validateAndFormatProfilePhone("+44", "7700 900077"), {
    isValid: true,
    value: "+44 7700 900077",
    error: "",
  });
  assert.deepEqual(validateAndFormatProfilePhone("+91", "9876543210"), {
    isValid: true,
    value: "+91 9876543210",
    error: "",
  });

  // Rejects too-short phone numbers
  const tooShort = validateAndFormatProfilePhone("+91", "123");
  assert.equal(tooShort.isValid, false);
  assert.match(tooShort.error, /7 to 15 digits/i);
});

test("student settings renders responsive country selector label and inline phone validation", async () => {
  const settings = await read("../web/src/app/settings/page.jsx");

  assert.match(settings, /parseProfilePhone/);
  assert.match(settings, /validateAndFormatProfilePhone/);
  assert.match(settings, /flex flex-col min-\[420px\]:flex-row min-\[420px\]:items-center gap-2/);
  assert.match(settings, /aria-label="Country calling code"/);
  assert.match(settings, /<option value="">Select country<\/option>/);
  assert.match(settings, /PHONE_COUNTRY_CODES\.map/);
  assert.match(settings, /min-w-0 min-\[420px\]:flex-1/);
  assert.match(settings, /role="alert"/);
});

test("student Settings Profile Info includes all editable student fields with read-only email, locked graduation year, and single Resume control", async () => {
  const settings = await read("../web/src/app/settings/page.jsx");
  const studentStart = settings.indexOf("{/* STUDENT PROFILE FIELDS */}");
  assert.notEqual(studentStart, -1);
  const studentBlock = settings.slice(studentStart);

  for (const needle of [
    'id="settings-student-name"',
    'id="settings-student-headline"',
    'id="settings-student-email"',
    "readOnly",
    'id="settings-student-country-code"',
    'id="settings-student-phone"',
    'id="settings-student-location"',
    'id="settings-student-college"',
    'id="settings-student-course"',
    'id="settings-student-branch"',
    'id="settings-student-grad-year"',
    "disabled={graduationYearVerified}",
    "readOnly={graduationYearVerified}",
    "Admin-verified graduation year is locked and cannot be edited.",
    'id="settings-student-experience-level"',
    'id="settings-student-open-to-work"',
    'id="settings-student-portfolio"',
    'id="settings-student-github"',
    'id="settings-student-linkedin"',
    'id="settings-student-bio"',
    "Bio & Career Statement",
    "<ResumeManager",
    "Add skill",
    'id="settings-student-interests"',
    "Add project",
    "Add certification",
    "Add achievement",
    'graduationYearLocked: graduationYearVerified',
  ]) {
    assert.ok(studentBlock.includes(needle) || settings.includes(needle), `Missing ${needle} in student Settings`);
  }

  const resumeCount = (settings.match(/<ResumeManager/g) || []).length;
  assert.equal(resumeCount, 1, "Settings should render exactly one Resume upload control");
});
