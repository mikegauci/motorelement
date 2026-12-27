type Page<T> = { data: T[] | null; error: { message: string } | null };

// Callers must sort by a stable unique key last. Finish reading before mutating
// the result set, otherwise offsets could skip rows during a retry sweep.
export async function collectRows<T>(
  read: (from: number, to: number) => PromiseLike<Page<T>>,
  options: { accept?: (row: T) => boolean; limit?: number } = {}
): Promise<Page<T>> {
  const size = 500;
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await read(from, from + size - 1);
    if (error || !data) return { data: null, error: error ?? { message: "Missing page" } };
    for (const row of data) {
      if (!options.accept || options.accept(row)) rows.push(row);
      if (rows.length === options.limit) return { data: rows, error: null };
    }
    if (data.length < size) return { data: rows, error: null };
  }
}

export async function allRows<T>(
  label: string,
  read: (from: number, to: number) => PromiseLike<Page<T>>,
  options?: Parameters<typeof collectRows<T>>[1]
): Promise<T[]> {
  const { data, error } = await collectRows(read, options);
  if (!data) throw new Error(`${label}: ${error?.message}`);
  return data;
}
