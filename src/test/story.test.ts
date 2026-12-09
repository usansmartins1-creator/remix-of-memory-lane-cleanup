import { describe, expect, it } from "vitest";
import { MAX_STORY_PHOTOS, selectStoryPhotos } from "@/lib/photos/story";
import type { PhotoAsset } from "@/lib/photos/types";

function photo(id: string, takenAt: string): PhotoAsset {
  return { id, uri: `https://example.com/${id}.jpg`, kind: "photo", takenAt, sizeBytes: 1024, width: 600, height: 600 };
}

/** `count` photos on 5 December of `year`, oldest first. */
function yearPhotos(year: number, count: number): PhotoAsset[] {
  return Array.from({ length: count }, (_, k) =>
    photo(`p-${year}-${k}`, new Date(year, 11, 5, 10, k).toISOString()),
  );
}

describe("story reel photo cap", () => {
  it("caps the story at 15 photos", () => {
    const library = [...yearPhotos(2023, 8), ...yearPhotos(2024, 8), ...yearPhotos(2025, 8)];
    expect(library).toHaveLength(24);
    const story = selectStoryPhotos(library);
    expect(MAX_STORY_PHOTOS).toBe(15);
    expect(story).toHaveLength(15);
  });

  it("spreads the 15 slots evenly across the years present", () => {
    const story = selectStoryPhotos([...yearPhotos(2023, 8), ...yearPhotos(2024, 8), ...yearPhotos(2025, 8)]);
    const perYear = story.reduce<Record<string, number>>((acc, a) => {
      const y = String(new Date(a.takenAt).getFullYear());
      acc[y] = (acc[y] ?? 0) + 1;
      return acc;
    }, {});
    expect(perYear).toEqual({ "2023": 5, "2024": 5, "2025": 5 });
  });

  it("keeps every photo when the day has 15 or fewer", () => {
    const library = [...yearPhotos(2024, 7), ...yearPhotos(2025, 8)];
    expect(selectStoryPhotos(library)).toHaveLength(15);
  });

  it("plays photos oldest first even when they arrive shuffled", () => {
    const library = [...yearPhotos(2025, 3), ...yearPhotos(2023, 2)].reverse();
    const story = selectStoryPhotos(library);
    const times = story.map((a) => new Date(a.takenAt).getTime());
    expect([...times].sort((x, y) => x - y)).toEqual(times);
  });

  it("takes the oldest 15 when one year alone exceeds the limit", () => {
    const story = selectStoryPhotos(yearPhotos(2025, 30));
    expect(story).toHaveLength(15);
    expect(story.map((a) => a.id)).toEqual(yearPhotos(2025, 15).map((a) => a.id));
  });
});
