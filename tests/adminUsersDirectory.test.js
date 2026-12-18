import { RoleApplication, Audit } from '../api/src/models/RoleApplication.js';
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adminController } from "../api/src/controllers/adminController.js";
import { User } from "../api/src/models/User.js";
import Bookmark from "../api/src/models/Bookmark.js";
import adminRoutes from "../api/src/routes/adminRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Helper for mocked Express responses
const createMockResponse = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
};

// 1. Authorization check - uses the real admin router middleware chain
test("Admin authorization: Only authorized administrators can access users directory", (t) => {
  t.mock.method(Audit,"create",async () => ({}));
  const globalLayers = adminRoutes.stack.filter((layer) => !layer.route);
  const middlewareNames = globalLayers.map((layer) => layer.name);

  assert.ok(middlewareNames.indexOf("authMiddleware") < middlewareNames.indexOf("requireAdmin"));

  const requireAdminLayer = globalLayers.find((layer) => layer.name === "requireAdmin");
  assert(requireAdminLayer, "Admin router must install the requireAdmin guard");

  const invokeGuard = (user) => {
    const result = { status: 200, nextCalled: false };
    const res = {
      status(code) {
        result.status = code;
        return this;
      },
      json() {
        return this;
      },
    };
    requireAdminLayer.handle({ user }, res, () => {
      result.nextCalled = true;
    });
    return result;
  };

  const student = invokeGuard({ id: "std-1", role: "student", email: "student@test.com" });
  const company = invokeGuard({ id: "com-1", role: "company", email: "company@test.com" });
  const missing = invokeGuard(null);
  const admin = invokeGuard({ id: "adm-1", role: "admin", email: "admin@test.com" });

  assert.equal(student.status, 403);
  assert.equal(student.nextCalled, false);
  assert.equal(company.status, 403);
  assert.equal(company.nextCalled, false);
  assert.equal(missing.status, 403);
  assert.equal(missing.nextCalled, false);
  assert.equal(admin.status, 200);
  assert.equal(admin.nextCalled, true);
});

// 2. Student community tags: 6 supported tags (Student default hidden in UI + 5 visible badges)
test("Student community tags: Default is Student, supports Contributor/Promoter/Ambassador/Maintainer/Admin", () => {
  const componentPath = path.resolve(__dirname, "../web/src/components/StudentRoleTag.jsx");
  const componentSource = fs.readFileSync(componentPath, "utf-8");

  // Model defaults and allowed writes
  const roleTagPath = User.schema.path("roleTag");
  assert.deepEqual(
    [...roleTagPath.enumValues],
    ["Student", "Contributor", "Promoter", "Ambassador", "Maintainer", "Admin"]
  );
  assert.equal(roleTagPath.defaultValue, "Student");

  // Verify component source definitions
  for (const tag of ["Student", "Contributor", "Promoter", "Ambassador", "Maintainer", "Admin"]) {
    assert(componentSource.includes(`${tag}:`), `Must define '${tag}'`);
  }
  assert(!componentSource.includes("Regular Student"), "Regular Student must be removed");
});

test("Legacy stored tags are normalized on document validation without changing account role", async () => {
  const legacyStudent = new User({ accountType:"individual",roles:["student"],
    name: "Legacy Student",
    email: "legacy-student@example.edu",
    phone: "1000000001",
    password: "test-password",
    role: "student",
    roleTag: "Regular Student",
  });
  await legacyStudent.validate();
  assert.equal(legacyStudent.roleTag, "Student");
  assert.equal(legacyStudent.role, "student");

  const legacyAdmin = new User({ accountType:"individual",roles:["student","admin"],
    name: "Legacy Admin",
    email: "legacy-admin@example.edu",
    phone: "1000000002",
    password: "test-password",
    role: "admin",
    roleTag: "Admin",
  });
  await legacyAdmin.validate();
  assert.equal(legacyAdmin.roleTag, "Admin");
  assert.equal(legacyAdmin.role, "student");
});

test("Registration defaults: Students get Student and non-students get no elevated tag", () => {
  const userServicePath = path.resolve(__dirname, "../api/src/services/userService.js");
  const source = fs.readFileSync(userServicePath, "utf-8");

  assert(
    source.includes("roleTag: role === 'student' ? 'Student' : null"),
    "Registration must default students to Student"
  );
  assert(!source.includes("role === 'admin' ? 'Admin'"));
});

// 3. Student community tag update enforcement
test("Student role tag update: Rejects unsupported tags and accepts all 6 supported tags", async (t) => {
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const origFindById = User.findById;

  User.findOneAndUpdate = (query, update) => {
    const doc = {
      _id: query._id,
      name: "Student One",
      role: "student",
      roleTag: update.$set.roleTag,
    };
    return {
      select: async () => doc,
    };
  };

  User.findById = () => ({
    select: async () => ({ role: "student" }),
  });

  t.after(() => {
    User.findOneAndUpdate = origFindOneAndUpdate;
    User.findById = origFindById;
  });

  // Test A: Unsupported tags rejected
  for (const invalidTag of ["Regular Student", "Regular", "SuperAdmin"]) {
    const resInvalid = createMockResponse();
    await adminController.updateRoleTag(
      { params: { id: "std-1" }, body: { roleTag: invalidTag } },
      resInvalid,
      () => {}
    );
    assert.equal(resInvalid.statusCode, 400, `${invalidTag} must not be assignable`);
  }

  // Test B: All 6 supported tags accepted
  for (const validTag of ["Student", "Contributor", "Promoter", "Ambassador", "Maintainer", "Admin"]) {
    const resValid = createMockResponse();
    await adminController.updateRoleTag(
      { params: { id: "std-1" }, body: { roleTag: validTag } },
      resValid,
      () => {}
    );
    assert.equal(resValid.statusCode, 200);
    assert.equal(resValid.body.data.roleTag, validTag);
  }
});

test("Community tags cannot be assigned to non-student accounts", async (t) => {
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const origFindById = User.findById;

  User.findOneAndUpdate = () => ({ select: async () => null });
  User.findById = () => ({ select: async () => ({ role: "company" }) });

  t.after(() => {
    User.findOneAndUpdate = origFindOneAndUpdate;
    User.findById = origFindById;
  });

  const res = createMockResponse();
  await adminController.updateRoleTag(
    { params: { id: "company-1" }, body: { roleTag: "Ambassador" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 400);
  assert(res.body.message.includes("Community tags apply strictly to students"));
});

// 4. Role and community tag separation
test("Role and community tag separation: Tag update does not modify account role", async (t) => {
  const origFindOneAndUpdate = User.findOneAndUpdate;

  let capturedUpdate = null;
  let capturedQuery = null;
  User.findOneAndUpdate = (query, update) => {
    capturedQuery = query;
    capturedUpdate = update;
    return {
      select: async () => ({
        _id: query._id,
        role: "student", // Account role remains student
        roleTag: update.$set.roleTag,
      }),
    };
  };

  t.after(() => {
    User.findOneAndUpdate = origFindOneAndUpdate;
  });

  const res = createMockResponse();
  await adminController.updateRoleTag(
    { params: { id: "std-1" }, body: { roleTag: "Ambassador" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(capturedQuery, { _id: "std-1", role: "student" });
  assert.equal(capturedUpdate.$set.role, undefined, "Account role must NOT be modified by roleTag endpoint");
  assert.equal(capturedUpdate.$set.roleTag, "Ambassador");
});

// 5. Account role tabs: All Users, Students, Companies, Admins (No Colleges category)
test("Account-role tabs: Filter supports all, student, company, admin; college is not a category", async (t) => {
  const origFind = User.find;
  const origCount = User.countDocuments;
  let capturedFilter = null;

  User.find = (filter) => {
    capturedFilter = filter;
    return {
      select: () => ({
        sort: () => ({
          skip: () => ({
            limit: async () => [],
          }),
        }),
      }),
    };
  };
  User.countDocuments = async () => 0;

  t.after(() => {
    User.find = origFind;
    User.countDocuments = origCount;
  });

  // A. All Users tab: filter.role is undefined (matches all roles including college)
  const resAll = createMockResponse();
  await adminController.getUsers({ query: { role: "all" } }, resAll, () => {});
  assert.equal(capturedFilter.roles, undefined);

  // B. Students tab
  const resStudent = createMockResponse();
  await adminController.getUsers({ query: { role: "student" } }, resStudent, () => {});
  assert.equal(capturedFilter.roles, "student");

  // C. Companies tab
  const resCompany = createMockResponse();
  await adminController.getUsers({ query: { role: "company" } }, resCompany, () => {});
  assert.equal(capturedFilter.roles, "company");

  // D. Admins tab
  const resAdmin = createMockResponse();
  await adminController.getUsers({ query: { role: "admin" } }, resAdmin, () => {});
  assert.equal(capturedFilter.roles, "admin");

  // E. Colleges are not a selectable category; the parameter must not become a filter
  const resCollege = createMockResponse();
  await adminController.getUsers({ query: { role: "college" } }, resCollege, () => {});
  assert.equal(capturedFilter.roles, undefined, "College must not be a directory category filter");
});

// 6. Pass-out year filtering
test("Pass-out year filter: Correctly filters by graduationYear or unspecified years", async (t) => {
  const origFind = User.find;
  const origCount = User.countDocuments;
  let capturedFilter = null;

  User.find = (filter) => {
    capturedFilter = filter;
    return {
      select: () => ({
        sort: () => ({
          skip: () => ({
            limit: async () => [],
          }),
        }),
      }),
    };
  };
  User.countDocuments = async () => 0;

  t.after(() => {
    User.find = origFind;
    User.countDocuments = origCount;
  });

  // Specific year filter (e.g. 2026)
  const resYear = createMockResponse();
  await adminController.getUsers(
    { query: { role: "student", graduationYear: "2026" } },
    resYear,
    () => {}
  );
  assert.equal(capturedFilter.graduationYear, 2026);

  // Missing / unspecified year aliases
  for (const value of ["missing", "none", "unspecified"]) {
    const resMissing = createMockResponse();
    await adminController.getUsers(
      { query: { role: "student", graduationYear: value } },
      resMissing,
      () => {}
    );
    assert.deepEqual(capturedFilter.graduationYear, { $in: [null, undefined, 0] });
  }

  // "All" and invalid values must not constrain the query
  for (const value of ["all", "not-a-year"]) {
    const resNoFilter = createMockResponse();
    await adminController.getUsers(
      { query: { role: "student", graduationYear: value } },
      resNoFilter,
      () => {}
    );
    assert.equal(capturedFilter.graduationYear, undefined);
  }
});

// 6b. The stored graduationYear is present in the safe admin-only directory response
test("Pass-out year API response: graduationYear is returned without secrets", async (t) => {
  t.mock.method(RoleApplication,"find",() => ({select:() => ({lean:async () => []})}));
  t.mock.method(Bookmark, "aggregate", async () => []);
  const origFind = User.find;
  const origCount = User.countDocuments;

  User.find = () => ({
    select: (projection) => {
      assert(projection.includes("-password"));
      assert(projection.includes("-refreshTokens"));
      return {
        sort: () => ({
          skip: () => ({
            limit: async () => [
              {
                _id: "std-1",
                name: "Aisha",
                role: "student",
                roleTag: "Regular Student",
                graduationYear: 2027,
              },
            ],
          }),
        }),
      };
    },
  });
  User.countDocuments = async () => 1;

  t.after(() => {
    User.find = origFind;
    User.countDocuments = origCount;
  });

  const res = createMockResponse();
  await adminController.getUsers({ query: { role: "student" } }, res, () => {});

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data[0].graduationYear, 2027);
  assert.equal(res.body.data[0].password, undefined);
  assert.equal(res.body.data[0].refreshTokens, undefined);
});

// 7. Community tag filter in Students tab
test("Community tag filter: Filters by Student, Ambassador, and other supported tags", async (t) => {
  const origFind = User.find;
  const origCount = User.countDocuments;
  let capturedFilter = null;

  User.find = (filter) => {
    capturedFilter = filter;
    return {
      select: () => ({
        sort: () => ({
          skip: () => ({
            limit: async () => [],
          }),
        }),
      }),
    };
  };
  User.countDocuments = async () => 0;

  t.after(() => {
    User.find = origFind;
    User.countDocuments = origCount;
  });

  // Filter Student
  const resStudent = createMockResponse();
  await adminController.getUsers(
    { query: { role: "student", roleTag: "Student" } },
    resStudent,
    () => {}
  );
  assert(capturedFilter.roleTag.$in.includes("Student"));
  assert(capturedFilter.roleTag.$in.includes(null));

  // Filter Ambassador
  const resAmbassador = createMockResponse();
  await adminController.getUsers(
    { query: { role: "student", roleTag: "Ambassador" } },
    resAmbassador,
    () => {}
  );
  assert.equal(capturedFilter.roleTag, "Ambassador");

  // Unsupported values are ignored rather than becoming arbitrary Mongo filters
  const resUnsupported = createMockResponse();
  await adminController.getUsers(
    { query: { role: "student", roleTag: "NonExistentTag" } },
    resUnsupported,
    () => {}
  );
  assert.equal(capturedFilter.roleTag, undefined);
});

// 8. Safe projection: secrets never exposed
test("Security check: Sensitive credentials, refreshTokens, and OTPs are strictly excluded", async (t) => {
  const origFind = User.find;
  const origCount = User.countDocuments;
  let capturedProjection = "";

  User.find = () => ({
    select(proj) {
      capturedProjection = proj;
      return {
        sort: () => ({
          skip: () => ({
            limit: async () => [],
          }),
        }),
      };
    },
  });
  User.countDocuments = async () => 0;

  t.after(() => {
    User.find = origFind;
    User.countDocuments = origCount;
  });

  const res = createMockResponse();
  await adminController.getUsers({ query: { role: "all" } }, res, () => {});

  assert(capturedProjection.includes("-password"), "Must exclude password");
  assert(capturedProjection.includes("-refreshTokens"), "Must exclude refreshTokens");
  assert(capturedProjection.includes("-emailVerificationOtp"), "Must exclude email verification OTP");
  assert(capturedProjection.includes("-passwordResetOtp"), "Must exclude password reset OTP");
});

// 8b. Search, status, community tag and pass-out year filters combine predictably
test("Directory filters: Search, status, tag and pass-out year combine without collisions", async (t) => {
  const origFind = User.find;
  const origCount = User.countDocuments;
  let capturedFilter = null;

  User.find = (filter) => {
    capturedFilter = filter;
    return {
      select: () => ({
        sort: () => ({
          skip: () => ({
            limit: async () => [],
          }),
        }),
      }),
    };
  };
  User.countDocuments = async () => 0;

  t.after(() => {
    User.find = origFind;
    User.countDocuments = origCount;
  });

  const res = createMockResponse();
  await adminController.getUsers(
    {
      query: {
        role: "student",
        roleTag: "Student",
        graduationYear: "2026",
        status: "verified",
        search: "aisha",
        page: "2",
        limit: "10",
      },
    },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.equal(capturedFilter.roles, "student");
  assert.equal(capturedFilter.graduationYear, 2026);
  assert(capturedFilter.roleTag.$in.includes("Student"));
  assert.equal(capturedFilter.$and.length, 2);
  assert(capturedFilter.$and[0].$or.some((condition) => condition.emailVerified === true));
  assert(
    capturedFilter.$and[1].$or.some(
      (condition) => condition.name instanceof RegExp && condition.name.test("Aisha")
    )
  );
  assert.equal(res.body.pagination.page, 2);
  assert.equal(res.body.pagination.limit, 10);
});

// 9. Web Client API helper
test("adminService.getUserDirectory: correctly handles query parameters and maps paginated response", async (t) => {
  const originalFetch = globalThis.fetch;
  let calledEndpoint = "";
  globalThis.fetch = async (url) => {
    calledEndpoint = url;
    return Response.json({
      success: true,
      data: [
        { _id: "u-1", name: "Alice", role: "student", graduationYear: 2026, roleTag: "Regular Student" },
        { _id: "u-2", name: "Bob", role: "student", graduationYear: 2025, roleTag: "Ambassador" },
      ],
      pagination: {
        page: 1,
        limit: 10,
        total: 2,
        totalPages: 1,
      },
    });
  };

  const { adminService } = await import("../web/src/services/apiClient.js");
  const res = await adminService.getUserDirectory({
    role: "student",
    roleTag: "Ambassador",
    graduationYear: "2025",
    page: 1,
    limit: 10,
  });

  assert.equal(res.users.length, 2);
  assert.equal(res.pagination.total, 2);
  assert(calledEndpoint.includes("role=student"));
  assert(calledEndpoint.includes("roleTag=Ambassador"));
  assert(calledEndpoint.includes("graduationYear=2025"));

  t.after(() => {
    globalThis.fetch = originalFetch;
  });
});

// 10. Page UI cleanup and layout requirements
test("Page UI cleanup: Verifies removal of sidebar box, heading subtitle, banner, and Colleges tab", () => {
  const usersPagePath = path.resolve(__dirname, "../web/src/app/admin/users/page.jsx");
  const sidebarPath = path.resolve(__dirname, "../web/src/components/DashboardSidebar.jsx");

  const usersPageSource = fs.readFileSync(usersPagePath, "utf-8");
  const sidebarSource = fs.readFileSync(sidebarPath, "utf-8");

  // Sidebar cleanup: "Platform Master / All handles & verifications operational" box removed
  assert(!sidebarSource.includes("Platform Master"), "Platform Master box must be removed from sidebar");
  assert(!sidebarSource.includes("All handles & verifications operational"), "Box text must be removed from sidebar");

  // Page cleanup: subtitle under Users & Handles heading removed
  assert(usersPageSource.includes('title="Users & Handles"'));
  assert(usersPageSource.includes('subtitle=""'), "Subtitle under Users & Handles heading must be empty string / removed");

  // Page cleanup: Large banner removed
  assert(!usersPageSource.includes("Platform Users & Role Directory"), "Large directory banner must be removed");
  assert(!usersPageSource.includes("Student System Role Tags Directory"), "Legacy tags banner must be removed");

  // Directory tabs: Colleges tab removed, only All Users, Students, Companies, Admins
  assert(usersPageSource.includes('label: "All Users"'));
  assert(usersPageSource.includes('label: "Students"'));
  assert(usersPageSource.includes('label: "Companies"'));
  assert(usersPageSource.includes('label: "Admins"'));
  assert(!usersPageSource.includes('label: "Colleges"'), "Colleges tab must NOT exist in ROLE_TABS");

  // Filter conditions: Tag and Pass-out year filters shown strictly in Students tab
  assert(usersPageSource.includes("isStudentTab &&"));
  assert(usersPageSource.includes("Pass-out:"));
  assert(usersPageSource.includes("No accounts found"), "Empty state must be visible when no accounts match");

  // Assignment options and filters expose all 6 supported community tags
  for (const tag of ["Student", "Contributor", "Promoter", "Ambassador", "Maintainer", "Admin"]) {
    assert(
      usersPageSource.includes(`<option value="${tag}">`),
      `${tag} must be an assignable student tag`
    );
  }
  assert(!usersPageSource.includes("Regular Student"));

  // Admin dashboard copy must not advertise obsolete elevated tags and tags section is removed
  const dashboardPath = path.resolve(__dirname, "../web/src/app/admin/dashboard/page.jsx");
  const dashboardSource = fs.readFileSync(dashboardPath, "utf-8");
  assert(!dashboardSource.includes("Admin, Maintainer, Promoter, Contributor, or Ambassador"));
  assert(!dashboardSource.includes("Student Community Tags Assignment"), "Tags assignment removed from dashboard");
  assert(usersPageSource.includes("Student"));
  assert(usersPageSource.includes("Ambassador"));
});
