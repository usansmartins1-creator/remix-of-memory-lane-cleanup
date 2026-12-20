import type { PhotoAsset, PhotoLibraryProvider, SimilarGroup, SimilarScanResult } from "./types";
import { onThisDay, sameDay, similarDays, reviewedGroupIds } from "./cleanup-state";

const CAMERAS = ["iPhone 15 Pro", "Pixel 8", "Fujifilm X-T4", "Sony A7 III", "iPhone 12"];
const PLACES = ["Lisbon, PT", "Brooklyn, NY", "Kyoto, JP", "Big Sur, CA", "Reykjavík, IS", "Mexico City, MX", "Amalfi, IT"];
const CAPTIONS = ["Golden hour walk", "Sunday market", "Road trip", "Birthday dinner", "First snow", "Beach day", "Rooftop night"];
const MB = 1024 * 1024;

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}
const pic = (seed: string, w = 900, h = 1300) => `https://picsum.photos/seed/${seed}/${w}/${h}`;

function screenshotSvg(i: number): string {
  const apps = ["Boarding pass", "Receipt #4821", "Chat with Sam", "Map: Hotel", "Recipe notes", "Error 404", "Tracking #ZX91", "Wi‑Fi password", "Meme", "Calendar"];
  const hue = (i * 47) % 360;
  const label = apps[i % apps.length] ?? "Screenshot";
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='390' height='844'><rect width='100%' height='100%' fill='hsl(${hue},30%,96%)'/><rect y='0' width='390' height='90' fill='hsl(${hue},55%,45%)'/><text x='24' y='62' font-family='sans-serif' font-size='24' fill='white' font-weight='bold'>${label}</text>${Array.from({ length: 9 }, (_, k) => `<rect x='24' y='${130 + k * 70}' rx='10' width='${200 + ((k * 53 + i * 31) % 140)}' height='44' fill='hsl(${hue},25%,${82 - (k % 3) * 6}%)'/>`).join("")}<text x='24' y='820' font-family='monospace' font-size='14' fill='#888'>9:41 · screenshot ${i + 1}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildMockLibrary(today = new Date()): PhotoAsset[] {
  const r = rng(42);
  const out: PhotoAsset[] = [];
  const thisYear = today.getFullYear();
  for (let y = thisYear - 7; y < thisYear; y++) {
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const d = new Date(y, today.getMonth(), today.getDate(), 9 + Math.floor(r() * 11), Math.floor(r() * 60));
      out.push({
        id: `otd-${y}-${k}`, uri: pic(`mem${y}${k}`), kind: "photo", takenAt: d.toISOString(),
        sizeBytes: Math.round((2 + r() * 4) * MB), width: 900, height: 1300,
        caption: CAPTIONS[Math.floor(r() * CAPTIONS.length)] ?? "Memory",
        exif: { camera: CAMERAS[Math.floor(r() * CAMERAS.length)] ?? "Camera", iso: [100, 200, 400, 800][Math.floor(r() * 4)] ?? 100, aperture: `f/${(1.8 + r() * 4).toFixed(1)}`, shutter: `1/${[60, 125, 250, 500][Math.floor(r() * 4)]}`, location: PLACES[Math.floor(r() * PLACES.length)] ?? "" },
      });
    }
  }
  for (let i = 0; i < 70; i++) {
    const d = i < 10 ? new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, i) : new Date(today.getTime() - i * 36e5 * 7);
    out.push({ id: `ss-${i}`, uri: screenshotSvg(i), kind: "screenshot", takenAt: d.toISOString(), sizeBytes: Math.round((0.4 + r() * 1.6) * MB), width: 390, height: 844, exif: { camera: "Screenshot" } });
  }
  for (let offset = -5; offset <= 0; offset++) {
  for (let g = 0; g < 3; g++) {
    const size = 5 + g;
    for (let k = 0; k < size; k++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 12 + g, 5, k);
      out.push({
        id: `burst-${offset}-${g}-${k}`, uri: `${pic(`burst${g}`, 600, 600)}?v=${k}`, kind: "photo", takenAt: d.toISOString(),
        sizeBytes: Math.round((2.5 + r() * 2) * MB), width: 600, height: 600, burstId: `burst-${offset}-${g}`,
        exif: { camera: "iPhone 15 Pro", iso: 64 + k * 20, aperture: "f/1.8", shutter: `1/${250 + k * 50}`, location: PLACES[g] ?? "" },
      });
    }
  }
  }
  // Matching-date groups in previous years demonstrate isolated flashback cleanup.
  for (const year of [thisYear - 2, thisYear - 3]) {
    for (let k = 0; k < 5; k++) {
      const d = new Date(year, today.getMonth(), today.getDate(), 12, 5, k);
      if (d.getMonth() !== today.getMonth() || d.getDate() !== today.getDate()) continue;
      out.push({
        id: `past-burst-${year}-${k}`, burstId: `past-burst-${year}`,
        uri: `${pic(`burst${year}`, 600, 600)}?v=${k}`, kind: "photo", takenAt: d.toISOString(),
        sizeBytes: Math.round((2.5 + r() * 2) * MB), width: 600, height: 600,
        exif: { camera: "iPhone 15 Pro", location: PLACES[0] ?? "" },
      });
    }
  }
  // Video takes: a few clips of the same scene on today's date, this year and an earlier one.
  for (const [year, takes] of [[thisYear, 3], [thisYear, 2], [thisYear - 1, 4]] as const) {
    const scene = out.filter((a) => a.kind === "video").length;
    for (let k = 0; k < takes; k++) {
      const d = new Date(year, today.getMonth(), today.getDate(), 15, scene, k * 20);
      if (d.getMonth() !== today.getMonth() || d.getDate() !== today.getDate()) continue;
      out.push({
        id: `take-${scene}-${k}`, burstId: `takes-${scene}`, uri: `${pic(`take${scene}`, 600, 600)}?v=${k}`, kind: "video",
        takenAt: d.toISOString(), sizeBytes: Math.round((40 + r() * 140) * MB), width: 1080, height: 1920,
        durationSeconds: Math.round(8 + r() * 70),
      });
    }
  }
  return out;
}

export class MockPhotoProvider implements PhotoLibraryProvider {
  readonly name = "Sample library (browser)";
  private assets: PhotoAsset[];
  constructor(today = new Date()) { this.assets = buildMockLibrary(today); }
  async requestPermission() { return true; }
  async getOnThisDay(date: Date) {
    return this.assets
      .filter((a) => a.kind === "photo" && !a.burstId)
      .filter((a) => { const d = new Date(a.takenAt); return d.getMonth() === date.getMonth() && d.getDate() === date.getDate() && d.getFullYear() < date.getFullYear(); })
      .sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  }
  async getScreenshots(limit: number, options?: { excludeIds?: string[]; date?: Date }) {
    const excluded = new Set(options?.excludeIds ?? []);
    return this.assets.filter((a) => a.kind === "screenshot" && !excluded.has(a.id) && (!options?.date || sameDay(new Date(a.takenAt), options.date))).slice(0, limit);
  }
  async getSimilarGroups(limit: number, date = new Date()): Promise<SimilarGroup[]> { return this.similar("photo", limit, date); }
  async getSimilarVideos(limit: number, date = new Date()): Promise<SimilarScanResult> {
    return { groups: this.similar("video", limit, date), diagnostics: null };
  }
  async getVideoSource(id: string) {
    if (!this.assets.some((asset) => asset.id === id && asset.kind === "video")) throw new Error("This video is no longer available.");
    // Public CC0 demo clip, never used for a native photo-library asset.
    return "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
  }
  private similar(kind: "photo" | "video", limit: number, date: Date): SimilarGroup[] {
    const map = new Map<string, PhotoAsset[]>();
    const excluded = new Set(reviewedGroupIds());
    for (const a of this.assets) if (!excluded.has(a.id) && a.kind === kind && a.burstId && onThisDay(new Date(a.takenAt), date)) map.set(a.burstId, [...(map.get(a.burstId) ?? []), a]);
    // Sample burst images are equally similar; use stable order for ties.
    // Avoid leaving a seventh frame unreviewable: show five plus two.
    const groups = [...map].flatMap(([id, assets]) => {
      const batches: SimilarGroup[] = [];
      for (let offset = 0; offset < assets.length;) {
        const remaining = assets.length - offset;
        const size = remaining === 7 ? 5 : Math.min(6, remaining);
        if (size < 2) break;
        batches.push({ id: offset === 0 ? id : `${id}-${offset}`, assets: assets.slice(offset, offset + size) });
        offset += size;
      }
      return batches;
    });
    return similarDays(groups).flatMap((day) => day.groups.slice(0, Math.max(0, limit)));
  }
  async deleteAssets(ids: string[]): Promise<{ deleted: string[]; freedBytes: number; unavailable?: string[] }> {
    const set = new Set(ids);
    const gone = this.assets.filter((a) => set.has(a.id));
    this.assets = this.assets.filter((a) => !set.has(a.id));
    const deleted = new Set(gone.map((a) => a.id));
    return { deleted: [...deleted], unavailable: [...set].filter((id) => !deleted.has(id)), freedBytes: gone.reduce((s, a) => s + a.sizeBytes, 0) };
  }
}
