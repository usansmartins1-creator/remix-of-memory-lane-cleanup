import { beforeEach, describe, expect, it } from "vitest";
import { EXTRA_SCREENSHOTS, keptScreenshotIds, nextDays, rememberScreenshot, savingsEstimate } from "@/lib/photos/cleanup-state";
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

  it("limits similar groups to the requested calendar day", async () => {
    const p = new MockPhotoProvider(new Date(2026, 11, 2));
    const groups = await p.getSimilarGroups(30, new Date(2026, 11, 1));
    expect(groups).toHaveLength(3);
    expect(groups.flatMap((g) => g.assets).every((a) => dayKey(new Date(a.takenAt)) === "2026-12-01")).toBe(true);
    expect(await p.getSimilarGroups(30, new Date(2026, 11, 3))).toEqual([]);
  });

  it("estimates only removable images after keeping three per group", async () => {
    const today = new Date(2026, 11, 2);
    const p = new MockPhotoProvider(today);
    const groups = await p.getSimilarGroups(1, today);
    const assets = groups[0]?.assets ?? [];
    expect(assets).toHaveLength(5);
    const expected = [...assets].sort((a, b) => a.sizeBytes - b.sizeBytes).slice(0, 2).reduce((sum, a) => sum + a.sizeBytes, 0);
    expect(savingsEstimate([], groups)).toBe(expected);
  });

  it("resolves music to the published asset host for a bundled iPhone origin", () => {
    expect(musicSource({ protocol: "capacitor:", hostname: "localhost" })).toBe("https://memory-lane-cleanup.lovable.app/__l5e/assets-v1/50435175-2457-4b98-933b-ac424061872d/memories_piano_loop.mp3");
    expect(musicSource({ protocol: "http:", hostname: "localhost" })).toBe("/__l5e/assets-v1/50435175-2457-4b98-933b-ac424061872d/memories_piano_loop.mp3");
  });
});