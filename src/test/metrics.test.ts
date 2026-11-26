import { describe, expect, it } from "vitest";
import { applyCleanup, canSelectMore, currentStreak, emptyMetrics } from "@/lib/photos/metrics";

describe("cleanup metrics", () => {
  it("increments streak on consecutive days", () => {
    const a = applyCleanup(emptyMetrics, 2, 100, new Date(2026, 10, 25));
    const b = applyCleanup(a, 1, 50, new Date(2026, 10, 26));
    expect(b.streak).toBe(2);
    expect(b.cleanedCount).toBe(3);
    expect(b.freedBytes).toBe(150);
  });
  it("resets streak after a missed day", () => {
    const a = applyCleanup(emptyMetrics, 1, 1, new Date(2026, 10, 20));
    expect(applyCleanup(a, 1, 1, new Date(2026, 10, 26)).streak).toBe(1);
    expect(currentStreak(a, new Date(2026, 10, 26))).toBe(0);
  });
  it("allows keeping at most 3 similar photos", () => {
    expect(canSelectMore(2)).toBe(true);
    expect(canSelectMore(3)).toBe(false);
  });
});
