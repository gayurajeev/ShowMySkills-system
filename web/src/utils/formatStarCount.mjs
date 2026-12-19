export function formatStarCount(value) {
  const count = Math.max(0, Math.floor(Number(value) || 0));
  if (count < 1000) {
    return String(count);
  }
  if (count < 1_000_000) {
    return `${Math.floor(count / 1000)}k`;
  }
  return `${Math.floor(count / 1_000_000)}M`;
}
