import coursesAndBranches from "../data/dropdown/courses_and_branch.json";
import skillOptions from "../data/dropdown/skill.json";
import interestOptions from "../data/dropdown/interest.json";

export const COURSES_AND_BRANCHES = coursesAndBranches;

export const COURSE_OPTIONS = coursesAndBranches
  .map((entry) => entry?.course)
  .filter(Boolean);

export const ALL_BRANCHES = Array.from(
  new Set(coursesAndBranches.flatMap((entry) => entry?.branches || []))
).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

export function getBranchesForCourse(courseName) {
  const match = coursesAndBranches.find((entry) => entry?.course === courseName);
  if (match && Array.isArray(match.branches) && match.branches.length > 0) {
    return match.branches;
  }
  return ALL_BRANCHES;
}

export const GRADUATION_YEARS = Array.from({ length: 13 }, (_, idx) => String(2020 + idx));

export const POPULAR_SKILLS = skillOptions;

export const POPULAR_INTERESTS = interestOptions;
