import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";

import {
  createCompressedDatabaseBackup,
  msUntilNextIstTime,
  runDatabaseBackup,
} from "../api/src/services/backupService.js";

test("msUntilNextIstTime calculates delay to next 04:00 AM IST", () => {
  // 03:30 AM IST = 22:00 UTC previous day
  const before4amIst = new Date("2026-12-18T22:00:00.000Z");
  assert.equal(msUntilNextIstTime(4, 0, before4amIst), 30 * 60 * 1000);

  // 05:00 AM IST = 23:30 UTC previous day -> next 4 AM IST is 23 hours later
  const after4amIst = new Date("2026-12-18T23:30:00.000Z");
  assert.equal(msUntilNextIstTime(4, 0, after4amIst), 23 * 60 * 60 * 1000);
});

test("createCompressedDatabaseBackup exports non-system collections as gzipped JSON", async () => {
  const mockDb = {
    databaseName: "showmyskills_test",
    listCollections: () => ({
      toArray: async () => [
        { name: "users" },
        { name: "system.indexes" },
        { name: "internships" },
      ],
    }),
    collection: (name) => ({
      find: () => ({
        toArray: async () =>
          name === "users"
            ? [{ _id: "u1", name: "Sidharth" }]
            : [{ _id: "i1", title: "SWE Intern" }],
      }),
    }),
  };

  const backup = await createCompressedDatabaseBackup(mockDb);
  assert.match(backup.filename, /^showmyskills-backup-\d{4}-\d{2}-\d{2}\.json\.gz$/);
  assert.equal(backup.collectionsCount, 2);
  assert.equal(backup.documentsCount, 2);

  const parsed = JSON.parse(zlib.gunzipSync(backup.buffer).toString("utf8"));
  assert.equal(parsed.database, "showmyskills_test");
  assert.deepEqual(parsed.collections.users, [{ _id: "u1", name: "Sidharth" }]);
  assert.deepEqual(parsed.collections.internships, [{ _id: "i1", title: "SWE Intern" }]);
  assert.equal("system.indexes" in parsed.collections, false);
});

test("runDatabaseBackup emails compressed archive to info@xyphx.com by default", async () => {
  const mockDb = {
    databaseName: "showmyskills_test",
    listCollections: () => ({ toArray: async () => [{ name: "users" }] }),
    collection: () => ({ find: () => ({ toArray: async () => [{ _id: "u1" }] }) }),
  };

  let sentPayload = null;
  const mockResend = {
    emails: {
      send: async (payload) => {
        sentPayload = payload;
        return { data: { id: "msg_123" } };
      },
    },
  };

  const result = await runDatabaseBackup(
    {},
    {
      db: mockDb,
      resendClient: mockResend,
      emailConfig: { from: "ShowMySkills <noreply@xyphx.com>" },
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.to, "info@xyphx.com");
  assert.equal(result.messageId, "msg_123");
  assert.deepEqual(sentPayload.to, ["info@xyphx.com"]);
  assert.equal(sentPayload.attachments.length, 1);
  assert.equal(sentPayload.attachments[0].filename, result.filename);
  assert.ok(Buffer.isBuffer(sentPayload.attachments[0].content));
});
