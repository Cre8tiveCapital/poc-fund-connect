export function fundingProgress(raised: number, goal: number) {
  const value = goal > 0 ? Math.min(100, Math.max(0, raised / goal * 100)) : 0;
  const label = value > 0 && value < 0.01 ? "<0.01" : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return { value, label };
}