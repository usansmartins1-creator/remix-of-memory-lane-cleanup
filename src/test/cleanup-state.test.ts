import { beforeEach, describe, expect, it } from "vitest";
import { EXTRA_SCREENSHOTS, keptScreenshotIds, nextDays, rememberScreenshot, savingsEstimate, onThisDay, similarDays } from "@/lib/photos/cleanup-state";
import { MockPhotoProvider } from "@/lib/photos/mock-provider";
import { dayKey } from "@/lib/photos/metrics";
import { musicSource } from "@/lib/photos/use-reel-audio";

describe("extended cleanup rules", () => {
  beforeEach(() => localStorage.clear());

  it("remembers a kept screenshot across subsequent library reads", async () => {
    rememberScreenshot("ss-0");
    rememberScreenshot("ss-0");
    expect(keptScreenshotIds()).toEqual(["ss-0"]);
    const shots = await new MockPhotoProvider().getScreenshots(10, { excludeIds: keptScreenshotIds() });
    expect(shots.map((a) => a.id)).not.toContain("ss-0");
    expect(shots).toHaveLength(10);
    expect(shots[0]?.id).toBe("ss-1");
  });

  it("offers 50 different screenshots, excluding earlier choices before the limit", async () => {
    const p = new MockPhotoProvider();
    const earlier = await p.getScreenshots(10);
    const more = await p.getScreenshots(EXTRA_SCREENSHOTS, { excludeIds: earlier.map((a) => a.id) });
    expect(more).toHaveLength(50);
    expect(more[0]?.id).toBe("ss-10");
    expect(more.at(-1)?.id).toBe("ss-59");
  });

  it("starts with screenshots from today only", async () => {
    const today = new Date(2026, 11, 2, 12);
    const shots = await new MockPhotoProvider(today).getScreenshots(100, { date: today });
    expect(shots).toHaveLength(10);
    expect(shots.every((a) => dayKey(new Date(a.takenAt)) === "2026-12-02")).toBe(true);
  });

  it("builds exactly five calendar days before the completed day across a year boundary", () => {
    expect(nextDays(new Date(2027, 0, 3), -1).map(dayKey)).toEqual(["2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30", "2026-12-29"]);
  });

  it("builds exactly five calendar days ahead without repeating the completed day", () => {
    expect(nextDays(new Date(2026, 11, 29), 1).map(dayKey)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  });

  it("limits similar groups to the requested month/day across years", async () => {
    const p = new MockPhotoProvider(new Date(2026, 11, 2));
    const groups = await p.getSimilarGroups(30, new Date(2026, 11, 1));
    expect(groups).toHaveLength(4);
    expect(groups.flatMap((g) => g.assets).every((a) => dayKey(new Date(a.takenAt)) === "2026-12-01")).toBe(true);
    expect(await p.getSimilarGroups(30, new Date(2026, 11, 3))).toEqual([]);
  });

  it("groups five Dec 5 2024 photos and five Dec 5 2023 photos separately", async () => {
    const p = new MockPhotoProvider(new Date(2026, 11, 5));
    const days = similarDays(await p.getSimilarGroups(30, new Date(2026, 11, 5)));
    expect(days.map((day) => dayKey(day.date))).toEqual(["2026-12-05", "2024-12-05", "2023-12-05"]);
    for (const date of ["2024-12-05", "2023-12-05"]) {
      const day = days.find((item) => dayKey(item.date) === date);
      expect(day?.groups).toHaveLength(1);
      expect(day?.groups[0]?.assets).toHaveLength(5);
      expect(day?.groups[0]?.assets.map((asset) => dayKey(new Date(asset.takenAt)))).toEqual(Array(5).fill(date));
    }
  });

  it("caps sample groups at six and retains all seven similar frames", async () => {
    const today = new Date(2026, 11, 5);
    const groups = await new MockPhotoProvider(today).getSimilarGroups(30, today);
    expect(groups.every((group) => group.assets.length >= 2 && group.assets.length <= 6)).toBe(true);
    const seven = groups.filter((group) => group.assets.some((asset) => asset.burstId === "burst-0-2"));
    expect(seven.map((group) => group.assets.length)).toEqual([5, 2]);
    const ids = seven.flatMap((group) => group.assets.map((asset) => asset.id));
    expect(new Set(ids).size).toBe(7);
    expect(ids).toHaveLength(7);
  });

  it("excludes other dates and future years but includes the selected year", () => {
    const selected = new Date(2026, 11, 5);
    expect(onThisDay(new Date(2024, 11, 5, 23, 59), selected)).toBe(true);
    expect(onThisDay(new Date(2023, 11, 5), selected)).toBe(true);
    expect(onThisDay(new Date(2026, 11, 5), selected)).toBe(true);
    expect(onThisDay(new Date(2027, 11, 5), selected)).toBe(false);
    expect(onThisDay(new Date(2024, 11, 4), selected)).toBe(false);
    expect(onThisDay(new Date(2024, 10, 5), selected)).toBe(false);
  });

  it("applies the group limit separately to each year's day", async () => {
    const p = new MockPhotoProvider(new Date(2026, 11, 5));
    const groups = await p.getSimilarGroups(1, new Date(2026, 11, 5));
    expect(groups).toHaveLength(3);
    expect(groups.map((group) => dayKey(new Date(group.assets[0]?.takenAt ?? "")))).toEqual(["2026-12-05", "2024-12-05", "2023-12-05"]);
    expect(await p.getSimilarGroups(0, new Date(2026, 11, 5))).toEqual([]);
  });

  it("does not turn February 29 into March 1 in non-leap years", () => {
    expect(onThisDay(new Date(2024, 1, 29), new Date(2028, 1, 29))).toBe(true);
    expect(onThisDay(new Date(2023, 2, 1), new Date(2028, 1, 29))).toBe(false);
  });

  it("estimates only removable images after keeping three per group", async () => {
    const today = new Date(2026, 11, 2);
    const p = new MockPhotoProvider(today);
    const groups = await p.getSimilarGroups(1, today);
    const assets = groups[0]?.assets ?? [];
    expect(assets).toHaveLength(5);
    const expected = groups.reduce((total, group) => total + [...group.assets]
      .sort((a, b) => a.sizeBytes - b.sizeBytes).slice(0, 2).reduce((sum, a) => sum + a.sizeBytes, 0), 0);
    expect(savingsEstimate([], groups)).toBe(expected);
  });

  it("resolves music to a bundled local clip instead of a remote asset host", () => {
    expect(musicSource(0)).toBe("/music/memory-01.mp3");
    expect(musicSource(49)).toBe("/music/memory-50.mp3");
  });
});
describe("remembered group photos", () => {
  beforeEach(() => localStorage.clear());

  it("never offers reviewed photos again, even before a deletion is confirmed", async () => {
    const { rememberGroup, reviewedGroupIds, pendingGroupDeletionIds, confirmGroupDeletions } = await import("@/lib/photos/cleanup-state");
    const p = new MockPhotoProvider();
    const group = (await p.getSimilarGroups(30))[0]!;
    rememberGroup(group, new Set([group.assets[0]!.id]));
    expect(reviewedGroupIds()).toEqual(group.assets.map((a) => a.id));
    expect(pendingGroupDeletionIds()).toEqual(group.assets.slice(1).map((a) => a.id));
    const reopened = await new MockPhotoProvider().getSimilarGroups(30);
    expect(reopened.flatMap((g) => g.assets).some((a) => group.assets.some((b) => a.id === b.id))).toBe(false);
    confirmGroupDeletions([group.assets[1]!.id]);
    expect(pendingGroupDeletionIds()).toEqual(group.assets.slice(2).map((a) => a.id));
    // Retrying the same group must not enqueue a photo that was already deleted.
    rememberGroup(group, new Set([group.assets[0]!.id]));
    expect(pendingGroupDeletionIds()).not.toContain(group.assets[1]!.id);
  });

  it("remembers all-kept groups without creating a deletion request", async () => {
    const { rememberGroup, pendingGroupDeletionIds } = await import("@/lib/photos/cleanup-state");
    const p = new MockPhotoProvider();
    const group = (await p.getSimilarGroups(30))[0]!;
    rememberGroup(group, new Set(group.assets.map((a) => a.id)));
    expect(pendingGroupDeletionIds()).toEqual([]);
    expect((await p.getSimilarGroups(30)).some((g) => g.id === group.id)).toBe(false);
  });

  it("excludes remembered groups before the per-day limit so new groups are not hidden", async () => {
    const { rememberGroup } = await import("@/lib/photos/cleanup-state");
    const p = new MockPhotoProvider();
    const first = (await p.getSimilarGroups(1))[0]!;
    rememberGroup(first, new Set(first.assets.map((a) => a.id)));
    const next = (await p.getSimilarGroups(1))[0]!;
    expect(next.id).not.toBe(first.id);
    expect(next.assets.length).toBeGreaterThan(1);
  });
});
