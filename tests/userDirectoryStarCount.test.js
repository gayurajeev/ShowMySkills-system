import test from "node:test";
import assert from "node:assert/strict";

import { sanitizeDirectoryUser, userService } from "../api/src/services/userService.js";
import { userController } from "../api/src/controllers/userController.js";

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
