import type { PhotoAsset } from "./types";

/** The story reel never plays more than this many photos. */
export const MAX_STORY_PHOTOS = 15;

const takenMs = (a: PhotoAsset) => new Date(a.takenAt).getTime();
const byTakenAt = (a: PhotoAsset, b: PhotoAsset) => takenMs(a) - takenMs(b);

/**
 * Photos shown in the story reel: at most `limit`, spread evenly across the
 * years present so no single year fills the story, played oldest first.
 */
export function selectStoryPhotos(assets: PhotoAsset[], limit = MAX_STORY_PHOTOS): PhotoAsset[] {
  const sorted = [...assets].sort(byTakenAt);
  if (limit <= 0) return [];
  if (sorted.length <= limit) return sorted;

  const buckets = new Map<number, PhotoAsset[]>();
  for (const a of sorted) {
    const year = new Date(a.takenAt).getFullYear();
    const bucket = buckets.get(year);
    if (bucket) bucket.push(a);
    else buckets.set(year, [a]);
  }

  const picked: PhotoAsset[] = [];
  let round = 0;
  while (picked.length < limit) {
    let added = false;
    for (const bucket of buckets.values()) {
      const next = bucket[round];
      if (!next) continue;
      picked.push(next);
      added = true;
      if (picked.length === limit) break;
    }
    if (!added) break;
    round += 1;
  }
  return picked.sort(byTakenAt);
}
