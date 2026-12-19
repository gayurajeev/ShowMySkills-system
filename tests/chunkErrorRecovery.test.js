import test from "node:test";
import assert from "node:assert/strict";

import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_STORAGE_KEY,
  attemptChunkReload,
  isChunkLoadError,
  shouldAttemptChunkReload,
} from "../web/src/lib/chunkErrorRecovery.mjs";

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
}

test("isChunkLoadError detects Next.js/webpack chunk and dynamic import failures", () => {
  const webpackErr = new Error(
    "Loading chunk 9290 failed. (error: https://showmyskills.xyphx.com/_next/static/chunks/app/student/internships/page-9d58cd90ba90aae5.js)"
  );
  webpackErr.name = "ChunkLoadError";

  assert.equal(isChunkLoadError(webpackErr), true);
  assert.equal(
    isChunkLoadError({ message: "Loading chunk 412 failed." }),
    true
  );
  assert.equal(
    isChunkLoadError({ message: "Loading CSS chunk 10 failed." }),
    true
  );
  assert.equal(
    isChunkLoadError("Failed to fetch dynamically imported module: /_next/static/chunks/abc.js"),
    true
  );
  assert.equal(
    isChunkLoadError({ name: "TypeError", message: "Importing a module script failed." }),
    true
  );

  assert.equal(isChunkLoadError(new Error("NetworkError when attempting to fetch resource.")), false);
  assert.equal(isChunkLoadError(null), false);
  assert.equal(isChunkLoadError(""), false);
});

test("attemptChunkReload reloads once within the cooldown window and allows retry after cooldown", () => {
  const storage = createMemoryStorage();
  let reloadCount = 0;
  const reload = () => {
    reloadCount += 1;
  };

  assert.equal(shouldAttemptChunkReload(storage, 1000), true);

  const first = attemptChunkReload({ storage, reload, now: 1000 });
  assert.equal(first, true);
  assert.equal(reloadCount, 1);
  assert.equal(storage.getItem(CHUNK_RELOAD_STORAGE_KEY), "1000");

  // Immediate repeat within cooldown should be suppressed to prevent reload loops
  const second = attemptChunkReload({ storage, reload, now: 5000 });
  assert.equal(second, false);
  assert.equal(reloadCount, 1);

  // After cooldown expires, reload is allowed again
  const third = attemptChunkReload({
    storage,
    reload,
    now: 1000 + CHUNK_RELOAD_COOLDOWN_MS + 1,
  });
  assert.equal(third, true);
  assert.equal(reloadCount, 2);
});
