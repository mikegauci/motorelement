export function formatCents(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function centsToInput(cents: number) {
  return (cents / 100).toFixed(2);
}

export function inputToCents(value: string): number | null {
  const trimmed = value.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed) * 100);
}
