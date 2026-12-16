import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { User } from "../api/src/models/User.js";
import { adminController } from "../api/src/controllers/adminController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dashboardPath = path.resolve(__dirname, "../web/src/app/admin/dashboard/page.jsx");
const sidebarPath = path.resolve(__dirname, "../web/src/components/DashboardSidebar.jsx");
const dashboardSource = fs.readFileSync(dashboardPath, "utf-8");
const sidebarSource = fs.readFileSync(sidebarPath, "utf-8");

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

const usersPagePath = path.resolve(__dirname, "../web/src/app/admin/users/page.jsx");
const usersPageSource = fs.readFileSync(usersPagePath, "utf-8");

test("Community tags assignment is moved from dashboard to Users & Handles page", () => {
  // Dashboard must not have the student community tags assignment section
  assert(
    !dashboardSource.includes("Student Community Tags Assignment"),
    "Community tags assignment section must be removed from dashboard"
  );
  // Dashboard must focus on overview metrics and the three work queues
  assert(dashboardSource.includes("Active Students"));
  assert(dashboardSource.includes("Admin Access Applications"));
  assert(dashboardSource.includes("Verification & Credential Approvals"));
  assert(dashboardSource.includes("Tickets"));

  // Users & Handles page manages the 6 supported student community tags
  for (const tag of ["Student", "Contributor", "Promoter", "Ambassador", "Maintainer", "Admin"]) {
    assert(usersPageSource.includes(`value="${tag}"`), `Users & Handles must include ${tag}`);
  }
  assert(!usersPageSource.includes("Regular Student"));
});

test("Every student defaults to Student and unsupported tags normalize safely", async () => {
  const roleTagPath = User.schema.path("roleTag");
  assert.equal(roleTagPath.defaultValue, "Student");
  assert.deepEqual(
    [...roleTagPath.enumValues],
    ["Student", "Contributor", "Promoter", "Ambassador", "Maintainer", "Admin"]
  );

  assert(
    usersPageSource.includes("resolveStudentRoleTag(u.roleTag)"),
    "Users & Handles must normalize missing and legacy tags before displaying them"
  );

  const legacyStudent = new User({ accountType:"individual",roles:["student"],
    name: "Legacy Student",
    email: "legacy-dashboard@example.edu",
    phone: "1000000003",
    password: "test-password",
    role: "student",
    roleTag: "Regular Student",
  });
  await legacyStudent.validate();
  assert.equal(legacyStudent.roleTag, "Student");
  assert.equal(legacyStudent.role, "student");
});

test("Community tag assignment preserves the Student account role", async (t) => {
  const originalFindOneAndUpdate = User.findOneAndUpdate;
  const originalFindById = User.findById;
  let capturedQuery = null;
  let capturedUpdate = null;

  User.findOneAndUpdate = (query, update) => {
    capturedQuery = query;
    capturedUpdate = update;
    return {
      select: async () => ({
        _id: "std-1",
        name: "Student One",
        role: "student",
        roleTag: update.$set.roleTag,
      }),
    };
  };
  User.findById = () => ({ select: async () => ({ role: "student" }) });

  t.after(() => {
    User.findOneAndUpdate = originalFindOneAndUpdate;
    User.findById = originalFindById;
  });

  const res = createMockResponse();
  await adminController.updateRoleTag(
    { params: { id: "std-1" }, body: { roleTag: "Ambassador" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(capturedQuery, { _id: "std-1", role: "student" });
  assert.equal(capturedUpdate.$set.role, undefined, "Tag update must not modify account role");
  assert.equal(capturedUpdate.$set.roleTag, "Ambassador");
});

test("Unsupported tags cannot be assigned through the admin tag endpoint", async (t) => {
  const originalFindById = User.findById;
  User.findById = () => ({ select: async () => ({ role: "student" }) });

  t.after(() => {
    User.findById = originalFindById;
  });

  for (const invalidTag of ["Regular Student", "Regular", "SuperAdmin", "Unknown"]) {
    const res = createMockResponse();
    await adminController.updateRoleTag(
      { params: { id: "std-1" }, body: { roleTag: invalidTag } },
      res,
      () => {}
    );
    assert.equal(res.statusCode, 400, `${invalidTag} must not be assignable`);
  }
});

test("Sidebar Platform Master box is removed and unrelated admin features remain", () => {
  assert(!sidebarSource.includes("Platform Master"));
  assert(dashboardSource.includes("Admin Access Applications"));
  assert(dashboardSource.includes("getOverview"));
  assert(dashboardSource.includes("reviewVerification"));
});
