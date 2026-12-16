import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { User } from "../api/src/models/User.js";
import { SupportTicket } from "../api/src/models/SupportTicket.js";
import { Notification } from "../api/src/models/Notification.js";
import { adminController } from "../api/src/controllers/adminController.js";
import { supportController } from "../api/src/controllers/supportController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dashboardPath = path.resolve(__dirname, "../web/src/app/admin/dashboard/page.jsx");
const applicationsPagePath = path.resolve(__dirname, "../web/src/app/admin/applications/page.jsx");
const ticketsPagePath = path.resolve(__dirname, "../web/src/app/admin/tickets/page.jsx");
const notificationListPath = path.resolve(__dirname, "../web/src/features/notifications/NotificationList.mjs");

const dashboardSource = fs.readFileSync(dashboardPath, "utf-8");
const applicationsPageSource = fs.readFileSync(applicationsPagePath, "utf-8");
const ticketsPageSource = fs.readFileSync(ticketsPagePath, "utf-8");
const notificationListSource = fs.readFileSync(notificationListPath, "utf-8");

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
// 1. DASHBOARD PRESENTATION, EQUAL PRIORITY, & PROMINENT BADGES
// ─────────────────────────────────────────────────────────────

test("Dashboard presentation: all three queues have equal visual priority in a balanced grid", () => {
  // Equal priority 3-column layout
  assert(
    dashboardSource.includes("grid grid-cols-1 lg:grid-cols-3 gap-6"),
    "Dashboard must lay out the three queues in a balanced, equal 3-column grid"
  );

  // Label is changed to Tickets
  assert(dashboardSource.includes(">Tickets<") || dashboardSource.includes('truncate">Tickets<'));
  assert(
    !dashboardSource.includes("Support Tickets"),
    "Label 'Support Tickets' must be changed to 'Tickets' on the dashboard"
  );

  // Prominent notification-style count badges linking to management pages
  assert(dashboardSource.includes("rounded-2xl flex items-center justify-center font-black text-sm"));

  // Header / Card links to dedicated management pages
  assert(dashboardSource.includes('href="/admin/applications"'));
  assert(dashboardSource.includes('href="/admin/verifications"'));
  assert(dashboardSource.includes('href="/admin/tickets"'));

  // Zero-count handling is clear
  assert(dashboardSource.includes("No pending admin applications. Queue is clear (0)."));
  assert(dashboardSource.includes("No pending verifications. Queue is clear (0)."));
  assert(dashboardSource.includes("No active tickets. Queue is clear (0)."));
});

test("Dashboard copy simplification: helper copy is removed and work queues are prioritized", () => {
  const currentDashboardSource = fs.readFileSync(dashboardPath, "utf-8");
  const headerPath = path.resolve(__dirname, "../web/src/components/DashboardHeader.jsx");
  const headerSource = fs.readFileSync(headerPath, "utf-8");

  // Removed helper copy assertions
  assert(
    !headerSource.includes("System-wide handles, moderation queue, and network metrics"),
    "System-wide handles subtitle must be removed"
  );
  assert(
    !currentDashboardSource.includes("Real-time platform activity metrics and operational moderation queues."),
    "Overview subtitle must be removed"
  );
  assert(
    !currentDashboardSource.includes("Core admin credentials review"),
    "Admin apps helper copy must be removed"
  );
  assert(
    !currentDashboardSource.includes("Profile, institution & skill audits"),
    "Verifications helper copy must be removed"
  );
  assert(
    !currentDashboardSource.includes("Helpdesk, user inquiries & replies"),
    "Tickets helper copy must be removed"
  );
});

// ─────────────────────────────────────────────────────────────
// 2. TICKET STATUSES & STATUS TRANSITIONS
// ─────────────────────────────────────────────────────────────

test("Ticket model: supports professional states (new, viewed, in_progress, waiting_user, resolved, reopened)", () => {
  const statusPath = SupportTicket.schema.path("status");
  const enums = [...statusPath.enumValues];

  assert.equal(statusPath.defaultValue, "new");
  assert(enums.includes("new"), "Must support 'new'");
  assert(enums.includes("viewed"), "Must support 'viewed'");
  assert(enums.includes("in_progress"), "Must support 'in_progress'");
  assert(enums.includes("waiting_user"), "Must support 'waiting_user'");
  assert(enums.includes("resolved"), "Must support 'resolved'");
  assert(enums.includes("reopened"), "Must support 'reopened'");
});

test("Ticket inspection: getTicketById automatically advances 'new' to 'viewed' and logs history", async (t) => {
  const mockTicket = {
    _id: "ticket-101",
    name: "Alex Patel",
    email: "alex@college.edu",
    subject: "Need resume review help",
    status: "new",
    statusHistory: [],
    save: async function () {
      return this;
    },
  };

  const origFindById = SupportTicket.findById;
  SupportTicket.findById = () => ({
    populate: async () => mockTicket,
  });

  t.after(() => {
    SupportTicket.findById = origFindById;
  });

  const res = createMockResponse();
  await adminController.getTicketById(
    { params: { id: "ticket-101" }, user: { id: "admin-1", name: "Core Admin" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.equal(mockTicket.status, "viewed");
  assert.equal(mockTicket.statusHistory.length, 1);
  assert.equal(mockTicket.statusHistory[0].status, "viewed");
  assert.equal(mockTicket.statusHistory[0].changedBy, "Core Admin");
});

test("Ticket status update: validates transitions and persists status history", async (t) => {
  const mockTicket = {
    _id: "ticket-102",
    status: "viewed",
    statusHistory: [],
    save: async function () {
      return this;
    },
  };

  const origFindById = SupportTicket.findById;
  SupportTicket.findById = async () => mockTicket;

  t.after(() => {
    SupportTicket.findById = origFindById;
  });

  // Valid update to waiting_user
  const res = createMockResponse();
  await adminController.updateTicket(
    {
      params: { id: "ticket-102" },
      body: { status: "waiting_user", notes: "Waiting for student to supply student ID" },
      user: { id: "admin-1", name: "Support Admin" },
    },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert.equal(mockTicket.status, "waiting_user");
  assert.equal(mockTicket.statusHistory.length, 1);
  assert.equal(mockTicket.statusHistory[0].notes, "Waiting for student to supply student ID");

  // Invalid status rejected
  const invRes = createMockResponse();
  await adminController.updateTicket(
    { params: { id: "ticket-102" }, body: { status: "nonexistent_status" } },
    invRes,
    () => {}
  );
  assert.equal(invRes.statusCode, 400);
});

// ─────────────────────────────────────────────────────────────
// 3. ADMIN REPLY, CONVERSATION HISTORY & USER NOTIFICATION
// ─────────────────────────────────────────────────────────────

test("Admin reply: appends to conversation thread, updates status, and delivers notification to user", async (t) => {
  const mockTicket = {
    _id: "ticket-200",
    name: "Rohan Sharma",
    email: "rohan@campus.edu",
    userId: "user-rohan-123",
    subject: "Stipend questions",
    status: "in_progress",
    replies: [],
    statusHistory: [],
    response: "",
    save: async function () {
      return this;
    },
  };

  const origTicketFindById = SupportTicket.findById;
  const origUserFindById = User.findById;
  const origNotificationCreate = Notification.create;

  let capturedNotification = null;

  SupportTicket.findById = async () => mockTicket;
  User.findById = () => ({
    select: async () => ({ _id: "user-rohan-123", email: "rohan@campus.edu", name: "Rohan Sharma" }),
  });
  Notification.create = async (notifData) => {
    capturedNotification = notifData;
    return { _id: "notif-1", ...notifData };
  };

  t.after(() => {
    SupportTicket.findById = origTicketFindById;
    User.findById = origUserFindById;
    Notification.create = origNotificationCreate;
  });

  const res = createMockResponse();
  await adminController.replyTicket(
    {
      params: { id: "ticket-200" },
      body: {
        message: "Hi Rohan, the stipend for this internship is paid monthly at the end of each pay cycle.",
        status: "waiting_user",
      },
      user: { id: "admin-99", name: "Sara Admin" },
    },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert(res.body.success);
  assert.equal(mockTicket.status, "waiting_user");
  assert.equal(mockTicket.replies.length, 1);
  assert.equal(mockTicket.replies[0].senderRole, "admin");
  assert.equal(mockTicket.replies[0].senderName, "Sara Admin");
  assert(mockTicket.replies[0].message.includes("stipend for this internship"));

  // Check notification delivered to the correct user
  assert(capturedNotification, "Notification must be created");
  assert.equal(capturedNotification.user, "user-rohan-123");
  assert.equal(capturedNotification.type, "support_reply");
  assert(capturedNotification.title.includes("Support Reply: Stipend questions"));
  assert(capturedNotification.link.includes("ticketId=ticket-200"));
});

test("Admin reply: rejects empty reply message", async (t) => {
  const res = createMockResponse();
  await adminController.replyTicket(
    {
      params: { id: "ticket-200" },
      body: { message: "   " },
      user: { id: "admin-1" },
    },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

// ─────────────────────────────────────────────────────────────
// 4. RECIPIENT ISOLATION & USER ACCESS CHECKS
// ─────────────────────────────────────────────────────────────

test("Recipient isolation: users can only see their own tickets and replies", async (t) => {
  const origFind = SupportTicket.find;
  let capturedQuery = null;

  SupportTicket.find = (query) => {
    capturedQuery = query;
    return {
      sort: async () => [
        {
          _id: "ticket-user-1",
          userId: "user-target-id",
          email: "target@user.com",
          subject: "My Private Ticket",
        },
      ],
    };
  };

  t.after(() => {
    SupportTicket.find = origFind;
  });

  const res = createMockResponse();
  await supportController.getMyTickets(
    { user: { id: "user-target-id", email: "target@user.com" } },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 200);
  assert(capturedQuery, "Query must be constructed");
  // Check user ID and email isolation
  assert.deepEqual(capturedQuery.$or[0], { userId: "user-target-id" });
  assert.deepEqual(capturedQuery.$or[1], { email: "target@user.com" });
});

// ─────────────────────────────────────────────────────────────
// 5. NOTIFICATION LIST VISUAL TREATMENT
// ─────────────────────────────────────────────────────────────

test("User notification list: support replies have distinct subtle visual treatment", () => {
  assert(notificationListSource.includes("support_reply"));
  assert(notificationListSource.includes("Admin Reply"));
  assert(notificationListSource.includes("border-[#4B9C93]"));
  assert(notificationListSource.includes("bg-[#E6F7F3]"));
});

// ─────────────────────────────────────────────────────────────
// 6. DEDICATED MANAGEMENT PAGES EXIST AND ARE WIRED
// ─────────────────────────────────────────────────────────────

test("Dedicated management pages exist and are functional", () => {
  // Admin applications page
  assert(applicationsPageSource.includes("Admin Applications"));
  assert(applicationsPageSource.includes("Approve Application"));
  assert(applicationsPageSource.includes("Reject Application"));

  // Tickets page
  assert(ticketsPageSource.includes("Tickets Management"));
  assert(ticketsPageSource.includes("handleSendReply"));
  assert(ticketsPageSource.includes("handleStatusChange"));
  assert(ticketsPageSource.includes("Reply to Requester"));
  assert(ticketsPageSource.includes("waiting_user"));
});
