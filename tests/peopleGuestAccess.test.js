import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  PEOPLE_GUEST_LOGIN_PATH,
  getPeopleGuestModalContent,
  isPeopleGuest,
  resolvePeopleGuestAction,
} from "../web/src/features/people/guestPeopleUtils.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("guest People actions are blocked, remain non-mutating, and point to /login", () => {
  assert.equal(PEOPLE_GUEST_LOGIN_PATH, "/login");
  assert.equal(isPeopleGuest(""), true);
  assert.equal(isPeopleGuest(null), true);
  assert.equal(isPeopleGuest("   "), true);
  assert.equal(isPeopleGuest("authenticated-jwt"), false);

  for (const [action, expectedTitle] of [
    ["chat", /chat/i],
    ["portfolio", /portfolio/i],
    ["star", /star/i],
    ["profile", /profile/i],
  ]) {
    const triggered = [];
    const result = resolvePeopleGuestAction({
      accessToken: "",
      action,
      candidateName: "Asha Rao",
      onRequireLogin: (content) => triggered.push(content),
    });

    assert.equal(result.blocked, true);
    assert.equal(triggered.length, 1);
    assert.equal(result.modalContent.loginPath, "/login");
    assert.equal(result.modalContent.loginLabel, "Log In");
    assert.match(result.modalContent.title, expectedTitle);
    assert.match(result.modalContent.message, /Asha Rao/);
  }

  // Fallback with blank candidate name stays natural
  const fallback = getPeopleGuestModalContent("unknown");
  assert.equal(fallback.loginPath, "/login");
  assert.match(fallback.title, /log in/i);

  // Authenticated visitor is allowed without opening the guest modal
  let prompted = false;
  const authed = resolvePeopleGuestAction({
    accessToken: "student-jwt",
    action: "chat",
    candidateName: "Asha Rao",
    onRequireLogin: () => {
      prompted = true;
    },
  });
  assert.equal(authed.blocked, false);
  assert.equal(authed.modalContent, null);
  assert.equal(prompted, false);
});

test("GuestLoginModal enforces dialog semantics, Escape/backdrop/close dismissal, login link, and focus restoration without auto-dismiss", async () => {
  const modal = await read("../web/src/features/people/GuestLoginModal.jsx");

  // Centered modal and accessible dialog semantics
  assert.match(modal, /fixed inset-0[\s\S]*flex items-center justify-center/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby="people-guest-login-title"/);
  assert.match(modal, /aria-describedby="people-guest-login-description"/);

  // Clear Log In action navigating to /login and Close button
  assert.match(modal, /<Link[\s\S]*href=\{loginHref\}[\s\S]*\{modalContent\.loginLabel \|\| "Log In"\}/);
  assert.match(modal, /modalContent\.loginPath \|\| "\/login"/);
  assert.match(modal, /aria-label="Close login modal"/);

  // Outside click and Escape key close the modal
  assert.match(modal, /event\.target === event\.currentTarget[\s\S]*onClose\?\.\(\)/);
  assert.match(modal, /event\.key === "Escape"[\s\S]*onClose\?\.\(\)/);

  // Focus moves inside modal on open, traps Tab, and restores focus on close
  assert.match(modal, /loginLinkRef\.current\.focus\(\)/);
  assert.match(modal, /event\.key === "Tab"/);
  assert.match(modal, /restoreTarget\.focus\(\)/);

  // No auto-dismiss timer
  assert.doesNotMatch(modal, /setTimeout\s*\(/);
});

test("People page keeps cards scrollable for guests while gating card, Chat, Portfolio, Star, and + More interactions", async () => {
  const peoplePage = await read("../web/src/app/student/people/page.jsx");

  // Skips authenticated bookmarks fetch for guests while still loading public cards
  assert.match(peoplePage, /if \(isPeopleGuest\(tokenStorage\.getAccessToken\(\)\)\) return;/);
  assert.match(peoplePage, /peopleService\.listPage\(/);

  // Scrolling and page navigation controls remain intact
  assert.match(peoplePage, /Load More Innovators/);
  assert.match(peoplePage, /navigationMode === "pages"/);

  // Card, Star, + More, Chat, and Portfolio all guard before opening/navigating/mutating state
  assert.match(peoplePage, /onClick=\{\(event\) => guardGuestProfileAction\("profile", candidate, event\)\}/);
  assert.match(peoplePage, /if \(guardGuestProfileAction\("star", \{ id, name \}, event\)\) return;/);
  assert.match(peoplePage, /if \(guardGuestProfileAction\("profile", candidate, event\)\) return;\s*setSelectedCandidate\(candidate\);/);
  assert.match(peoplePage, /onClick=\{\(event\) => guardGuestProfileAction\("chat", candidate, event\)\}/);
  assert.match(peoplePage, /onClick=\{\(event\) => guardGuestProfileAction\("portfolio", candidate, event\)\}/);

  // Guard prevents default link navigation and stops propagation
  assert.match(peoplePage, /if \(result\.blocked && event\) \{\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*\}/);

  // Renders centered GuestLoginModal with clean close handler
  assert.match(peoplePage, /<GuestLoginModal[\s\S]*modalContent=\{guestLoginModal\}[\s\S]*onClose=\{\(\) => setGuestLoginModal\(null\)\}/);
});
