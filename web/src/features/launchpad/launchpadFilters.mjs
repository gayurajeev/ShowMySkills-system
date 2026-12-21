export const LAUNCHPAD_DISCIPLINES = [
  "Computer Science",
  "Industrial Engineering",
  "Mechanical Engineering",
  "Electrical Engineering",
  "Civil Engineering",
];

export const LAUNCHPAD_WORK_MODES = ["Remote", "Hybrid", "On-site"];
export const LAUNCHPAD_STIPEND_TYPES = ["Paid", "Unpaid"];
export const LAUNCHPAD_DURATIONS = [
  "1-2 Months",
  "3 Months",
  "6 Months",
  "6+ Months",
];

const DISCIPLINE_KEYWORDS = {
  "Computer Science": [
    "computer science",
    "software",
    "swe",
    "sde",
    "developer",
    "frontend",
    "backend",
    "full stack",
    "fullstack",
    "react",
    "node",
    "python",
    "java",
    "ai",
    "ml",
    "data",
    "cloud",
    "database",
    "cs",
  ],
  "Industrial Engineering": [
    "industrial",
    "operations",
    "supply chain",
    "logistics",
    "process",
    "manufacturing",
    "quality",
    "lean",
    "six sigma",
    "ie",
  ],
  "Mechanical Engineering": [
    "mechanical",
    "cad",
    "solidworks",
    "autocad",
    "ansys",
    "thermal",
    "robotics",
    "automotive",
    "hvac",
    "mechatronics",
  ],
  "Electrical Engineering": [
    "electrical",
    "electronics",
    "embedded",
    "vlsi",
    "pcb",
    "circuit",
    "power",
    "iot",
    "firmware",
    "signal",
    "eee",
    "ece",
  ],
  "Civil Engineering": [
    "civil",
    "structural",
    "construction",
    "surveying",
    "revit",
    "staad",
    "geotechnical",
    "transportation",
    "architecture",
  ],
};

function matchesDiscipline(item, selectedDisciplines) {
  if (!selectedDisciplines?.length) return true;

  const explicit = Array.isArray(item.disciplines)
    ? item.disciplines.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
    : [];

  if (explicit.length > 0) {
    return selectedDisciplines.some((selected) =>
      explicit.includes(selected.toLowerCase())
    );
  }

  const haystack = [
    item.position,
    item.oneLiner,
    item.about,
    ...(Array.isArray(item.allSkills) ? item.allSkills : item.skills || []),
  ]
    .join(" ")
    .toLowerCase();

  return selectedDisciplines.some((selected) => {
    const keywords = DISCIPLINE_KEYWORDS[selected] || [selected.toLowerCase()];
    return keywords.some((kw) => haystack.includes(kw));
  });
}

function matchesWorkMode(item, selectedWorkModes) {
  if (!selectedWorkModes?.length) return true;
  const explicit = String(item.workMode || "").trim().toLowerCase();
  const locationText = `${item.location || ""} ${item.oneLiner || ""} ${item.position || ""}`.toLowerCase();

  return selectedWorkModes.some((mode) => {
    const target = mode.toLowerCase();
    if (explicit) return explicit === target;
    if (target === "remote") return locationText.includes("remote") || locationText.includes("work from home") || locationText.includes("wfh");
    if (target === "hybrid") return locationText.includes("hybrid");
    if (target === "on-site") {
      return (
        locationText.includes("on-site") ||
        locationText.includes("onsite") ||
        locationText.includes("in-office") ||
        (!locationText.includes("remote") && !locationText.includes("hybrid") && Boolean(item.location))
      );
    }
    return false;
  });
}

function matchesStipendType(item, selectedStipends) {
  if (!selectedStipends?.length) return true;
  const explicit = String(item.stipendType || "").trim().toLowerCase();
  const stipendText = String(item.stipend || "").trim().toLowerCase();
  const isUnpaid =
    explicit === "unpaid" ||
    stipendText.includes("unpaid") ||
    stipendText === "0" ||
    stipendText === "₹0" ||
    stipendText === "$0";

  return selectedStipends.some((type) =>
    type.toLowerCase() === "unpaid" ? isUnpaid : !isUnpaid
  );
}

function matchesDuration(item, selectedDurations) {
  if (!selectedDurations?.length) return true;
  const text = String(item.duration || "").toLowerCase();
  const match = text.match(/(\d+)\s*(month|week)/i);
  const months = match
    ? match[2].toLowerCase().startsWith("week")
      ? Number(match[1]) / 4
      : Number(match[1])
    : null;

  return selectedDurations.some((bucket) => {
    if (text === bucket.toLowerCase()) return true;
    if (months === null) return false;
    if (bucket === "1-2 Months") return months >= 0.5 && months <= 2;
    if (bucket === "3 Months") return months > 2 && months <= 4;
    if (bucket === "6 Months") return months > 4 && months <= 6;
    if (bucket === "6+ Months") return months > 6;
    return false;
  });
}

export function matchesLaunchpadFilters(
  item,
  {
    searchQuery = "",
    disciplines = [],
    workModes = [],
    stipendTypes = [],
    durations = [],
  } = {}
) {
  if (!matchesDiscipline(item, disciplines)) return false;
  if (!matchesWorkMode(item, workModes)) return false;
  if (!matchesStipendType(item, stipendTypes)) return false;
  if (!matchesDuration(item, durations)) return false;

  const q = String(searchQuery || "").trim().toLowerCase();
  if (!q) return true;

  const skills = Array.isArray(item.allSkills) ? item.allSkills : item.skills || [];
  return (
    String(item.position || "").toLowerCase().includes(q) ||
    String(item.company || "").toLowerCase().includes(q) ||
    String(item.oneLiner || "").toLowerCase().includes(q) ||
    String(item.location || "").toLowerCase().includes(q) ||
    String(item.stipend || "").toLowerCase().includes(q) ||
    String(item.workMode || "").toLowerCase().includes(q) ||
    (Array.isArray(item.disciplines) ? item.disciplines.join(" ").toLowerCase().includes(q) : false) ||
    skills.some((s) => String(s || "").toLowerCase().includes(q))
  );
}
