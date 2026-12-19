import test from "node:test";
import assert from "node:assert/strict";

import { sanitizeDirectoryUser, userService } from "../api/src/services/userService.js";
import { userController } from "../api/src/controllers/userController.js";
import { bookmarkService } from "../api/src/services/bookmarkService.js";
import Bookmark from "../api/src/models/Bookmark.js";
import User from "../api/src/models/User.js";
import { formatStarCount } from "../web/src/utils/formatStarCount.mjs";

test("sanitizeDirectoryUser preserves numeric starCount while stripping private fields", () => {
  const sanitized = sanitizeDirectoryUser({
    _id: "67bb8e7d206f4a38b9c1d010",
    name: "Joel Jacob",
    email: "secret@example.com",
    password: "hashed-password",
    starCount: 7,
  });

  assert.equal(sanitized.name, "Joel Jacob");
  assert.equal(sanitized.starCount, 7);
  assert.equal("email" in sanitized, false);
  assert.equal("password" in sanitized, false);
});

test("userController.getUsers returns starCount computed by userService.searchUsers", async () => {
  const originalSearchUsers = userService.searchUsers;
  userService.searchUsers = async () => ({
    users: [
      {
        _id: "67bb8e7d206f4a38b9c1d010",
        name: "Joel Jacob",
        role: "student",
        starCount: 3,
      },
    ],
    pagination: { page: 1, limit: 24, total: 1, totalPages: 1 },
  });

  try {
    let payload = null;
    const res = {
      json(body) {
        payload = body;
      },
    };

    await userController.getUsers({ query: { role: "student", page: "1", limit: "24" } }, res, (err) => {
      throw err;
    });

    assert.equal(payload.success, true);
    assert.equal(payload.data.length, 1);
    assert.equal(payload.data[0].starCount, 3);
  } finally {
    userService.searchUsers = originalSearchUsers;
  }
});

test("bookmarkService.toggleCandidate persists starCount to User in DB", async () => {
  const originalFindOne = Bookmark.findOne;
  const originalCreate = Bookmark.create;
  const originalCount = Bookmark.countDocuments;
  const originalUpdateOne = User.updateOne;

  let persistedStarUpdate = null;
  Bookmark.findOne = async () => null;
  Bookmark.create = async (doc) => doc;
  Bookmark.countDocuments = async () => 4;
  User.updateOne = async (filter, update) => {
    persistedStarUpdate = { filter, update };
    return { modifiedCount: 1 };
  };

  try {
    const result = await bookmarkService.toggleCandidate("user-1", "candidate-2");
    assert.equal(result.saved, true);
    assert.equal(result.starCount, 4);
    assert.deepEqual(persistedStarUpdate, {
      filter: { _id: "candidate-2" },
      update: { $set: { starCount: 4 } },
    });
  } finally {
    Bookmark.findOne = originalFindOne;
    Bookmark.create = originalCreate;
    Bookmark.countDocuments = originalCount;
    User.updateOne = originalUpdateOne;
  }
});

test("formatStarCount formats 0-999, 1k-999k, and 1M+ thresholds", () => {
  assert.equal(formatStarCount(0), "0");
  assert.equal(formatStarCount(500), "500");
  assert.equal(formatStarCount(999), "999");
  assert.equal(formatStarCount(1000), "1k");
  assert.equal(formatStarCount(1999), "1k");
  assert.equal(formatStarCount(2000), "2k");
  assert.equal(formatStarCount(10_000), "10k");
  assert.equal(formatStarCount(11_000), "11k");
  assert.equal(formatStarCount(100_000), "100k");
  assert.equal(formatStarCount(999_999), "999k");
  assert.equal(formatStarCount(1_000_000), "1M");
  assert.equal(formatStarCount(2_500_000), "2M");
});
