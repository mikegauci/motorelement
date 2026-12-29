export function formatUsd(value: number) {
  return "$" + value.toFixed(value > 0 && value < 0.01 ? 4 : 2);
}
