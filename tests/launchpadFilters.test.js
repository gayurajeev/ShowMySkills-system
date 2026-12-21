import test from "node:test";
import assert from "node:assert/strict";

import {
  LAUNCHPAD_DISCIPLINES,
  matchesLaunchpadFilters,
} from "../web/src/features/launchpad/launchpadFilters.mjs";

const sampleItems = [
  {
    id: "1",
    position: "Software Engineering Intern",
    company: "Acme",
    oneLiner: "Build APIs",
    location: "Remote",
    stipend: "₹40,000 / mo",
    stipendType: "Paid",
    workMode: "Remote",
    duration: "3 Months",
    disciplines: ["Computer Science"],
    skills: ["Node.js", "React"],
  },
  {
    id: "2",
    position: "Supply Chain & Operations Intern",
    company: "LogiCorp",
    oneLiner: "Optimize manufacturing lines",
    location: "Bengaluru",
    stipend: "₹25,000 / mo",
    stipendType: "Paid",
    workMode: "On-site",
    duration: "6 Months",
    disciplines: ["Industrial Engineering"],
    skills: ["Lean", "Six Sigma"],
  },
  {
    id: "3",
    position: "CAD Design Intern",
    company: "MechWorks",
    oneLiner: "3D modeling in SolidWorks",
    location: "Pune",
    stipend: "Unpaid",
    stipendType: "Unpaid",
    workMode: "Hybrid",
    duration: "1-2 Months",
    disciplines: ["Mechanical Engineering"],
    skills: ["SolidWorks"],
  },
];

test("LAUNCHPAD_DISCIPLINES contains the 5 required engineering branches", () => {
  assert.deepEqual(LAUNCHPAD_DISCIPLINES, [
    "Computer Science",
    "Industrial Engineering",
    "Mechanical Engineering",
    "Electrical Engineering",
    "Civil Engineering",
  ]);
});

test("matchesLaunchpadFilters supports single and multi-select tick-mark disciplines", () => {
  const onlyCs = sampleItems.filter((item) =>
    matchesLaunchpadFilters(item, { disciplines: ["Computer Science"] })
  );
  assert.deepEqual(onlyCs.map((i) => i.id), ["1"]);

  const csAndIe = sampleItems.filter((item) =>
    matchesLaunchpadFilters(item, {
      disciplines: ["Computer Science", "Industrial Engineering"],
    })
  );
  assert.deepEqual(csAndIe.map((i) => i.id), ["1", "2"]);
});

test("matchesLaunchpadFilters filters by workMode, stipendType, duration, and searchQuery", () => {
  const paidRemote = sampleItems.filter((item) =>
    matchesLaunchpadFilters(item, { workModes: ["Remote"], stipendTypes: ["Paid"] })
  );
  assert.deepEqual(paidRemote.map((i) => i.id), ["1"]);

  const unpaidShort = sampleItems.filter((item) =>
    matchesLaunchpadFilters(item, { stipendTypes: ["Unpaid"], durations: ["1-2 Months"] })
  );
  assert.deepEqual(unpaidShort.map((i) => i.id), ["3"]);

  const searched = sampleItems.filter((item) =>
    matchesLaunchpadFilters(item, { searchQuery: "SolidWorks" })
  );
  assert.deepEqual(searched.map((i) => i.id), ["3"]);
});
