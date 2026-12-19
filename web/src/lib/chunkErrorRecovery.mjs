export const CHUNK_RELOAD_STORAGE_KEY = "sms_chunk_reload_at";
export const CHUNK_RELOAD_COOLDOWN_MS = 15000;

const CHUNK_ERROR_PATTERNS = [
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk [\w-]+ failed/i,
  /ChunkLoadError/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
];

/**
 * Determine whether an error or rejection reason represents a stale/failed
 * client bundle chunk load.
 */
export function isChunkLoadError(error) {
  if (!error) return false;

  if (typeof error === "string") {
    return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(error));
  }

  const name = typeof error.name === "string" ? error.name : "";
  const message = typeof error.message === "string" ? error.message : "";

  if (name === "ChunkLoadError") {
    return true;
  }

  return CHUNK_ERROR_PATTERNS.some(
    (pattern) => pattern.test(name) || pattern.test(message)
  );
}

/**
 * Guard against infinite reload loops when a chunk fails repeatedly (e.g. offline).
 */
export function shouldAttemptChunkReload(
  storage,
  now = Date.now(),
  cooldownMs = CHUNK_RELOAD_COOLDOWN_MS
) {
  if (!storage || typeof storage.getItem !== "function") {
    return true;
  }

  try {
    const raw = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return true;
    const lastReloadAt = Number(raw);
    if (!Number.isFinite(lastReloadAt)) return true;
    return now - lastReloadAt > cooldownMs;
  } catch {
    return true;
  }
}

/**
 * Reload the page at most once per cooldown window to recover from stale
 * deployment chunk hashes.
 */
export function attemptChunkReload({
  storage,
  reload,
  now = Date.now(),
  cooldownMs = CHUNK_RELOAD_COOLDOWN_MS,
} = {}) {
  if (typeof reload !== "function") {
    return false;
  }

  if (!shouldAttemptChunkReload(storage, now, cooldownMs)) {
    return false;
  }

  try {
    storage?.setItem?.(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }

  reload();
  return true;
}
