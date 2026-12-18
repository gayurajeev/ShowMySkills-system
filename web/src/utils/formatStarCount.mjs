export function formatStarCount(value) {
  const count = Math.max(0, Math.floor(Number(value) || 0));
  if (count < 1000) {
    return String(count);
  }
  const tenths = Math.floor(count / 100) / 10;
  return `${Number.isInteger(tenths) ? tenths.toFixed(0) : tenths.toFixed(1)}k`;
}
