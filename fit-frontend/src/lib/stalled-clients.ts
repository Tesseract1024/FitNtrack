export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export async function fetchAllMatchingPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<{ items: T[]; meta: PageMeta }>,
  pageSize = 100,
): Promise<T[]> {
  const first = await fetchPage(1, pageSize);
  if (first.meta.totalPages <= 1) return first.items;
  const rest = await Promise.all(
    Array.from({ length: first.meta.totalPages - 1 }, (_, i) => fetchPage(i + 2, pageSize)),
  );
  return [first.items, ...rest.map((r) => r.items)].flat();
}

export function filterAndPaginateStalledClients<T extends { id: string }>(
  clients: T[],
  stalledIds: Set<string>,
  page: number,
  pageSize = 20,
): { items: T[]; meta: PageMeta } {
  const filtered = clients.filter((c) => stalledIds.has(c.id));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    meta: { page: safePage, pageSize, total, totalPages },
  };
}
