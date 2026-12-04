import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dailyMusicIndex, MUSIC_CLIPS, musicSource } from "@/lib/photos/music";

const MAX_MUSIC_BYTES = 5 * 1024 * 1024;

describe("bundled memory music", () => {
  it("keeps exactly 50 local clips within the 5 MB storage limit", () => {
    expect(MUSIC_CLIPS).toHaveLength(50);
    const sizes = MUSIC_CLIPS.map((clip) => {
      const path = resolve(process.cwd(), "public", clip.url.slice(1));
      expect(existsSync(path), clip.url).toBe(true);
      expect(clip.url.startsWith("/music/")).toBe(true);
      expect(clip.url.startsWith("http")).toBe(false);
      return statSync(path).size;
    });
    expect(sizes.every((size) => size > 0)).toBe(true);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(MAX_MUSIC_BYTES);
  });

  it("uses a deterministic daily clip and only bundled paths", () => {
    expect(musicSource(0)).toBe("/music/memory-01.mp3");
    expect(musicSource(49)).toBe("/music/memory-50.mp3");
    expect(dailyMusicIndex(new Date(2026, 11, 4))).toBe(dailyMusicIndex(new Date(2026, 11, 4, 23, 59)));
  });
});
