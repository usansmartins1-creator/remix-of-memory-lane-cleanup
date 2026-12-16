import { dayKey } from "./metrics";
import type { PhotoAsset, SimilarGroup } from "./types";

const KEY = "rewind.kept-screenshots.v1";
export const EXTRA_SCREENSHOTS = 50;
export const EXTRA_DAYS = 5;

export function keptScreenshotIds(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

export function rememberScreenshot(id: string) {
  // Only IDs stay on this device; no image data is persisted.
  localStorage.setItem(KEY, JSON.stringify([...new Set([...keptScreenshotIds(), id])]));
}

const GROUP_KEY = "rewind.reviewed-groups.v1";
interface GroupReviewState { reviewed: string[]; pending: string[] }
function groupReviewState(): GroupReviewState {
  try {
    const value = JSON.parse(localStorage.getItem(GROUP_KEY) ?? "{}");
    const ids = (v: unknown): string[] => Array.isArray(v) ? v.filter((id): id is string => typeof id === "string") : [];
    return { reviewed: ids(value?.reviewed), pending: ids(value?.pending) };
  } catch { return { reviewed: [], pending: [] }; }
}
export const reviewedGroupIds = () => groupReviewState().reviewed;
export const pendingGroupDeletionIds = () => groupReviewState().pending;

/** Save decisions, not images. Unconfirmed deletions survive closing the app. */
export function rememberGroup(group: SimilarGroup, kept: Set<string>) {
  const state = groupReviewState();
  localStorage.setItem(GROUP_KEY, JSON.stringify({
    reviewed: [...new Set([...state.reviewed, ...group.assets.map((a) => a.id)])],
    pending: [...new Set([...state.pending, ...group.assets.filter((a) => !kept.has(a.id) && !state.reviewed.includes(a.id)).map((a) => a.id)])],
  }));
}
export function confirmGroupDeletions(deleted: string[]) {
  const state = groupReviewState();
  const gone = new Set(deleted);
  localStorage.setItem(GROUP_KEY, JSON.stringify({ ...state, pending: state.pending.filter((id) => !gone.has(id)) }));
}
/** Escape hatch: drop deletion choices the device cannot complete. Reviewed photos stay remembered. */
export function discardPendingGroupDeletions() {
  localStorage.setItem(GROUP_KEY, JSON.stringify({ ...groupReviewState(), pending: [] }));
}
export function unreviewedGroups(groups: SimilarGroup[]): SimilarGroup[] {
  const reviewed = new Set(reviewedGroupIds());
  return groups.map((group) => ({ ...group, assets: group.assets.filter((a) => !reviewed.has(a.id)) }))
    .filter((group) => group.assets.length > 1);
}

export function nextDays(day: Date, direction: 1 | -1): Date[] {
  return Array.from({ length: EXTRA_DAYS }, (_, i) => {
    const next = new Date(day);
    next.setDate(next.getDate() + direction * (i + 1));
    return next;
  });
}

export function sameDay(a: Date, b: Date) { return dayKey(a) === dayKey(b); }

/** Match the selected month/day in the selected year and all earlier years. */
export function onThisDay(created: Date, selected: Date) {
  return created.getMonth() === selected.getMonth() && created.getDate() === selected.getDate()
    && created.getFullYear() <= selected.getFullYear();
}

export interface SimilarDay { date: Date; groups: SimilarGroup[] }

/** Keep groups isolated by actual local date, even for custom providers. */
export function similarDays(groups: SimilarGroup[]): SimilarDay[] {
  const days = new Map<string, SimilarDay>();
  for (const group of groups) {
    const assetsByDay = new Map<string, PhotoAsset[]>();
    for (const asset of group.assets) {
      const date = new Date(asset.takenAt);
      if (!Number.isFinite(date.getTime())) continue;
      const key = dayKey(date);
      assetsByDay.set(key, [...(assetsByDay.get(key) ?? []), asset]);
    }
    for (const [key, assets] of assetsByDay) {
      const first = assets[0];
      if (assets.length < 2 || !first) continue;
      const day = days.get(key) ?? { date: new Date(first.takenAt), groups: [] };
      day.groups.push({ id: `${group.id}-${key}`, assets });
      days.set(key, day);
    }
  }
  return [...days.values()].sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function savingsEstimate(shots: PhotoAsset[], groups: SimilarGroup[]): number {
  const sizes = new Map(shots.map((a) => [a.id, a.sizeBytes]));
  for (const group of groups) {
    // Conservative estimate: keep three largest images in every group.
    for (const a of [...group.assets].sort((a, b) => b.sizeBytes - a.sizeBytes).slice(3)) sizes.set(a.id, a.sizeBytes);
  }
  return [...sizes.values()].reduce((sum, bytes) => sum + bytes, 0);
}