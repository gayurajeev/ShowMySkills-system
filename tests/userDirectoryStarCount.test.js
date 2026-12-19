import test from "node:test";
import assert from "node:assert/strict";

import { sanitizeDirectoryUser, userService } from "../api/src/services/userService.js";
import { userController } from "../api/src/controllers/userController.js";
import { bookmarkService } from "../api/src/services/bookmarkService.js";
import Bookmark from "../api/src/models/Bookmark.js";
import User from "../api/src/models/User.js";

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
