/** Shared page sizes so lists feel the same everywhere. */
export const PAGE = { list: 10, months: 12, feed: 15 } as const;

/** Parse a `?page=` value into a 1-based page number. */
export function pageParam(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Slice an in-memory list; clamps an out-of-range page to the last one. */
export function paginate<T>(items: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(page, pages);
  return { page: p, pages, total: items.length, items: items.slice((p - 1) * size, p * size) };
}

/** Build `path?..&page=n#anchor`, keeping other query params. */
export function pageHref(path: string, params: Record<string, string | undefined>, anchor?: string) {
  return (n: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    if (n > 1) q.set("page", String(n));
    const s = q.toString();
    return `${path}${s ? `?${s}` : ""}${anchor ? `#${anchor}` : ""}`;
  };
}
