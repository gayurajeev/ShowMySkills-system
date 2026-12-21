export const normalizeCompanyHandle = (raw = '') =>
  String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();

export const slugifyCompanyHandle = (value = '') =>
  normalizeCompanyHandle(value)
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 40);

export const getCompanyProfilePath = (handle = '') => {
  const slug = slugifyCompanyHandle(handle);
  return slug ? `/company/@${encodeURIComponent(slug)}` : '';
};
