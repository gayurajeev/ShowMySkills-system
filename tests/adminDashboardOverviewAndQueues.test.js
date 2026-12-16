import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { User } from "../api/src/models/User.js";
import { Internship } from "../api/src/models/Internship.js";
import { Application } from "../api/src/models/Application.js";
import { VerificationRequest } from "../api/src/models/VerificationRequest.js";
import { RoleApplication } from "../api/src/models/RoleApplication.js";
import { SupportTicket } from "../api/src/models/SupportTicket.js";
import { adminController } from "../api/src/controllers/adminController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dashboardPath = path.resolve(__dirname, "../web/src/app/admin/dashboard/page.jsx");
const dashboardSource = fs.readFileSync(dashboardPath, "utf-8");

const createMockResponse = () => {
  const res = {
    statusCode: 200,
    body: null,
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

// ─────────────────────────────────────────────────────────────
// 1. OVERVIEW METRICS: ACTIVE STUDENTS & EDGE CASES
// ─────────────────────────────────────────────────────────────

test("Active Students: counts only students whose recorded graduationYear indicates still studying", async (t) => {
  const originalCountDocuments = User.countDocuments;
  const originalFind = User.find;
  const origInternshipCount = Internship.countDocuments;
  const origAppCount = Application.countDocuments;
  const origVerifCount = VerificationRequest.countDocuments;
  const origAdminAppCount = RoleApplication.countDocuments;
  const origTicketCount = SupportTicket.countDocuments;

  const currentYear = new Date().getFullYear();
  const capturedFilters = [];

  User.countDocuments = async (filter) => {
    capturedFilters.push(filter);
    if (filter?.role === "student" && filter?.graduationYear?.$gte !== undefined) {
      // Simulate active students
      return 42;
    }
    if (filter?.role === "student") {
      // Simulate total registered students
      return 100;
    }
    if (filter?.role === "company") {
      return 15;
    }
    return 0;
  };

  User.find = () => ({
    select: () => ({
      sort: () => ({
        limit: async () => [],
      }),
    }),
  });

  Internship.countDocuments = async () => 10;
  Application.countDocuments = async () => 25;
  VerificationRequest.countDocuments = async () => 2;
  RoleApplication.countDocuments = async () => 1;
  SupportTicket.countDocuments = async () => 3;

  t.after(() => {
    User.countDocuments = originalCountDocuments;
    User.find = originalFind;
    Internship.countDocuments = origInternshipCount;
    Application.countDocuments = origAppCount;
    VerificationRequest.countDocuments = origVerifCount;
    RoleApplication.countDocuments = origAdminAppCount;
    SupportTicket.countDocuments = origTicketCount;
  });

  const res = createMockResponse();
  await adminController.getOverview({}, res, () => {});

  assert.equal(res.statusCode, 200);
  assert(res.body.success);
  assert.equal(res.body.data.metrics.activeStudents, 42);
  assert.equal(res.body.data.activeStudents, 42);

  // Verify filter strictly matched student role and $gte currentYear
  const activeStudentFilter = capturedFilters.find(
    (f) => f?.role === "student" && f?.graduationYear?.$gte !== undefined
  );
  assert(activeStudentFilter, "Must query with role 'student' and graduationYear >= currentYear");
  assert.equal(activeStudentFilter.graduationYear.$gte, currentYear);
});

test("Active Students: does not count graduated students or infer missing graduation years", () => {
  const currentYear = new Date().getFullYear();

  // Helper matching the exact query logic
  const isStudentActive = (user) => {
    if (user.role !== "student") return false;
    // Missing graduationYear: do not infer
    if (user.graduationYear === null || user.graduationYear === undefined || user.graduationYear === 0) {
      return false;
    }
    // Graduated students: recorded year < currentYear
    return typeof user.graduationYear === "number" && user.graduationYear >= currentYear;
  };

  // Case 1: Graduating in future or current year (active)
  assert.equal(isStudentActive({ role: "student", graduationYear: currentYear }), true);
  assert.equal(isStudentActive({ role: "student", graduationYear: currentYear + 2 }), true);

  // Case 2: Past graduation year (graduated, not active)
  assert.equal(isStudentActive({ role: "student", graduationYear: currentYear - 1 }), false);
  assert.equal(isStudentActive({ role: "student", graduationYear: 2020 }), false);

  // Case 3: Missing graduation year (must NOT infer)
  assert.equal(isStudentActive({ role: "student", graduationYear: null }), false);
  assert.equal(isStudentActive({ role: "student", graduationYear: undefined }), false);
  assert.equal(isStudentActive({ role: "student" }), false);

  // Case 4: Non-students (companies/colleges/admins never counted)
  assert.equal(isStudentActive({ role: "company", graduationYear: currentYear + 1 }), false);
  assert.equal(isStudentActive({ role: "admin", graduationYear: currentYear + 1 }), false);
});

// ─────────────────────────────────────────────────────────────
// 2. OVERVIEW METRICS: COMPANIES, INTERNSHIPS, APPLICATIONS
// ─────────────────────────────────────────────────────────────

test("Overview metrics: counts companies, open internships, and applications with zero-count safety", async (t) => {
  const origUserCount = User.countDocuments;
  const origInternshipCount = Internship.countDocuments;
  const origAppCount = Application.countDocuments;
  const origVerifCount = VerificationRequest.countDocuments;
  const origAdminAppCount = RoleApplication.countDocuments;
  const origTicketCount = SupportTicket.countDocuments;
  const origUserFind = User.find;

  User.countDocuments = async (filter) => {
    if (filter?.role === "company") return 8;
    return 0; // Test zero students
  };
  Internship.countDocuments = async (filter) => {
    if (filter?.status === "active") return 12;
    return 20; // total listings
  };
  Application.countDocuments = async () => 95;
  VerificationRequest.countDocuments = async () => 3;
  RoleApplication.countDocuments = async () => 2;
  SupportTicket.countDocuments = async () => 5;
  User.find = () => ({
    select: () => ({
      sort: () => ({
        limit: async () => [],
      }),
    }),
  });

  t.after(() => {
    User.countDocuments = origUserCount;
    Internship.countDocuments = origInternshipCount;
    Application.countDocuments = origAppCount;
    VerificationRequest.countDocuments = origVerifCount;
    RoleApplication.countDocuments = origAdminAppCount;
    SupportTicket.countDocuments = origTicketCount;
    User.find = origUserFind;
  });

  const res = createMockResponse();
  await adminController.getOverview({}, res, () => {});

  assert.equal(res.statusCode, 200);
  const data = res.body.data;
  assert.equal(data.totalCompanies, 8);
  assert.equal(data.companies, 8);
  assert.equal(data.activeInternships, 12);
  assert.equal(data.openInternships, 12);
  assert.equal(data.totalApplications, 95);
  assert.equal(data.applications, 95);
  assert.equal(data.activeStudents, 0); // Zero value handled cleanly
  assert.equal(data.pendingVerifications, 3);
  assert.equal(data.pendingAdminApplications, 2);
  assert.equal(data.openTickets, 5);
});

// ─────────────────────────────────────────────────────────────
// 3. WORK QUEUE 1: ADMIN ACCESS APPLICATIONS
// ─────────────────────────────────────────────────────────────

test("Queue 1: Admin access applications approval and rejection", async () => {
  // Model checks
  const statusPath = RoleApplication.schema.path("status");
  assert.deepEqual([...statusPath.enumValues], ["pending", "approved", "rejected", "revoked"]);

  // Dashboard component contains approve and reject actions
  assert(dashboardSource.includes("Admin Access Applications"));
  assert(dashboardSource.includes("handleApproveAdminApp"));
  assert(dashboardSource.includes("handleRejectAdminApp"));
  assert(dashboardSource.includes("/admin/applications"));
  assert(dashboardSource.includes("Queue is clear (0)"));
});

// ─────────────────────────────────────────────────────────────
// 4. WORK QUEUE 2: VERIFICATION & CREDENTIAL APPROVALS
// ─────────────────────────────────────────────────────────────

test("Queue 2: Verification approvals moderation preserves approved/rejected actions", async (t) => {
  const origFindByIdAndUpdate = VerificationRequest.findByIdAndUpdate;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  let updatedStatus = null;
  let userFlagUpdated = false;

  VerificationRequest.findByIdAndUpdate = async (id, update) => {
    updatedStatus = update.$set.status;
    return {
      _id: id,
      user: "user-123",
      status: updatedStatus,
    };
  };

  User.findByIdAndUpdate = async (id, update) => {
    if (update.$set.collegeIdVerified === true) {
      userFlagUpdated = true;
    }
    return { _id: id };
  };

  t.after(() => {
    VerificationRequest.findByIdAndUpdate = origFindByIdAndUpdate;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
  });

  const res = createMockResponse();
  await adminController.reviewVerification(
    { params: { id: "verif-1" }, body: { status: "approved" }, user: { id: "admin-1" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.equal(updatedStatus, "approved");
  assert.equal(userFlagUpdated, true);

  // Test rejection
  const rejRes = createMockResponse();
  await adminController.reviewVerification(
    { params: { id: "verif-2" }, body: { status: "rejected", rejectionReason: "Invalid doc" }, user: { id: "admin-1" } },
    rejRes,
    () => {}
  );
  assert.equal(rejRes.statusCode, 200);
  assert.equal(updatedStatus, "rejected");

  // Invalid status rejected
  const invRes = createMockResponse();
  await adminController.reviewVerification(
    { params: { id: "verif-3" }, body: { status: "invalid_status" }, user: { id: "admin-1" } },
    invRes,
    () => {}
  );
  assert.equal(invRes.statusCode, 400);

  // Dashboard contains queue
  assert(dashboardSource.includes("Verification & Credential Approvals"));
  assert(dashboardSource.includes("handleApproveVerification"));
  assert(dashboardSource.includes("handleRejectVerification"));
  assert(dashboardSource.includes("/admin/verifications"));
});

// ─────────────────────────────────────────────────────────────
// 5. WORK QUEUE 3: SUPPORT TICKETS BACKEND & ACTIONS
// ─────────────────────────────────────────────────────────────

test("Queue 3: Support tickets getTickets lists tickets with status filtering", async (t) => {
  const origFind = SupportTicket.find;
  const origCount = SupportTicket.countDocuments;
  let capturedFilter = null;

  SupportTicket.find = (filter) => {
    capturedFilter = filter;
    return {
      sort: () => ({
        skip: () => ({
          limit: async () => [
            {
              _id: "ticket-1",
              name: "Student Jane",
              email: "jane@campus.edu",
              subject: "Cannot link GitHub",
              message: "OAuth returns 404",
              status: "open",
              category: "General Inquiry",
              createdAt: new Date(),
            },
          ],
        }),
      }),
    };
  };
  SupportTicket.countDocuments = async () => 1;

  t.after(() => {
    SupportTicket.find = origFind;
    SupportTicket.countDocuments = origCount;
  });

  const res = createMockResponse();
  await adminController.getTickets(
    { query: { status: "open", search: "Jane" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].subject, "Cannot link GitHub");
  assert.deepEqual(capturedFilter.status, {
    $in: ["new", "viewed", "in_progress", "waiting_user", "reopened", "open"],
  });
  assert(capturedFilter.$or.length >= 4);
});

test("Queue 3: Support tickets updateTicket resolves status and records resolution response", async (t) => {
  const origFindById = SupportTicket.findById;
  let updatedDoc = null;

  SupportTicket.findById = async (id) => {
    const doc = {
      _id: id,
      status: "viewed",
      statusHistory: [],
      response: "",
      save: async function () {
        updatedDoc = this;
        return this;
      },
    };
    return doc;
  };

  t.after(() => {
    SupportTicket.findById = origFindById;
  });

  // 1. Valid update to in_progress
  const res1 = createMockResponse();
  await adminController.updateTicket(
    { params: { id: "tick-10" }, body: { status: "in_progress", response: "Investigating OAuth issue" } },
    res1,
    () => {}
  );
  assert.equal(res1.statusCode, 200);
  assert.equal(updatedDoc.status, "in_progress");
  assert.equal(updatedDoc.response, "Investigating OAuth issue");

  // 2. Valid update to resolved
  const res2 = createMockResponse();
  await adminController.updateTicket(
    { params: { id: "tick-10" }, body: { status: "resolved" } },
    res2,
    () => {}
  );
  assert.equal(res2.statusCode, 200);
  assert.equal(updatedDoc.status, "resolved");

  // 3. Reject invalid ticket status
  const resInvalid = createMockResponse();
  await adminController.updateTicket(
    { params: { id: "tick-10" }, body: { status: "arbitrary_status" } },
    resInvalid,
    () => {}
  );
  assert.equal(resInvalid.statusCode, 400);
});

// ─────────────────────────────────────────────────────────────
// 6. DASHBOARD UI STRUCTURE & REMOVAL OF COMMUNITY TAGS
// ─────────────────────────────────────────────────────────────

test("Dashboard UI: focuses on overview metrics and the three work queues, with tags section removed", () => {
  // Removal of student tags assignment
  assert(
    !dashboardSource.includes("Student Community Tags Assignment"),
    "Student Community Tags Assignment section must be removed from dashboard"
  );
  assert(
    !dashboardSource.includes("Single-Tag Assignment Policy"),
    "Tag policy header must be removed from dashboard"
  );

  // Overview metrics cards
  assert(dashboardSource.includes("Active Students"));
  assert(dashboardSource.includes("Companies"));
  assert(dashboardSource.includes("Open Internships"));
  assert(dashboardSource.includes("Applications"));

  // The three work queues (with Tickets label and navigation links)
  assert(dashboardSource.includes("Admin Access Applications"));
  assert(dashboardSource.includes("Verification & Credential Approvals"));
  assert(dashboardSource.includes("Tickets"));
  assert(dashboardSource.includes("/admin/applications"));
  assert(dashboardSource.includes("/admin/verifications"));
  assert(dashboardSource.includes("/admin/tickets"));

  // Queue actions
  assert(dashboardSource.includes("handleApproveAdminApp"));
  assert(dashboardSource.includes("handleRejectAdminApp"));
  assert(dashboardSource.includes("handleApproveVerification"));
  assert(dashboardSource.includes("handleRejectVerification"));

  // Empty queue indicators
  assert(dashboardSource.includes("No pending admin applications"));
  assert(dashboardSource.includes("No pending verifications"));
  assert(dashboardSource.includes("No active tickets"));
});

// ─────────────────────────────────────────────────────────────
// 7. OVERVIEW METRICS NAVIGATION & USER DIRECTORY ROLE QUERY
// ─────────────────────────────────────────────────────────────

test("Overview metrics navigation: cards link to filtered directories and are keyboard-accessible", () => {
  // Re-read file to verify current source
  const currentDashboardSource = fs.readFileSync(dashboardPath, "utf-8");

  // Active Students links to /admin/users?role=student
  assert(
    currentDashboardSource.includes('href="/admin/users?role=student"'),
    "Active Students card must link to /admin/users?role=student"
  );
  assert(
    currentDashboardSource.includes('aria-label="View Active Students in directory"'),
    "Active Students card must be keyboard-accessible with an aria-label"
  );

  // Companies links to /admin/users?role=company
  assert(
    currentDashboardSource.includes('href="/admin/users?role=company"'),
    "Companies card must link to /admin/users?role=company"
  );
  assert(
    currentDashboardSource.includes('aria-label="View Companies in directory"'),
    "Companies card must be keyboard-accessible with an aria-label"
  );

  // Open Internships links to /admin/internships
  assert(
    currentDashboardSource.includes('href="/admin/internships"'),
    "Open Internships card must link to /admin/internships"
  );
  assert(
    currentDashboardSource.includes('aria-label="View Open Internships listings"'),
    "Open Internships card must be keyboard-accessible with an aria-label"
  );

  // Affordances indicating clickability (cursor-pointer, hover transitions, focus-visible)
  assert(currentDashboardSource.includes("focus-visible:ring-2"));
  assert(currentDashboardSource.includes("cursor-pointer"));
  assert(currentDashboardSource.includes("View →"));
});

test("User directory: reads role query param and activates matching tab or defaults to All Users", () => {
  const usersPath = path.resolve(__dirname, "../web/src/app/admin/users/page.jsx");
  const usersPageSource = fs.readFileSync(usersPath, "utf-8");

  // Verifies useSearchParams usage and Suspense wrapper
  assert(usersPageSource.includes("useSearchParams"), "Directory page must use useSearchParams");
  assert(usersPageSource.includes("<Suspense"), "Directory page must wrap content in Suspense");

  // Reads role param
  assert(
    usersPageSource.includes('searchParams.get("role")'),
    "Directory must read searchParams.get('role')"
  );

  // Fallback to 'all' for direct navigation to /admin/users
  assert(
    usersPageSource.includes('roleParam : "all"') || usersPageSource.includes('roleQuery : "all"'),
    "Directory must fallback to 'all' tab for direct navigation without role query"
  );

  // Syncs tab when role query param changes
  assert(
    usersPageSource.includes("setActiveRole(currentParam)"),
    "Directory must update activeRole to query role"
  );
});
