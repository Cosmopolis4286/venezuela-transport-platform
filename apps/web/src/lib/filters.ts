/** The filters of a list page, kept in the URL so a view can be shared, bookmarked and paged. */
export function filterHref(
  base: string,
  params: Record<string, string | undefined>,
  change: Record<string, string | undefined> = {},
): string {
  const merged = { ...params, ...change };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return text ? `${base}?${text}` : base;
}
