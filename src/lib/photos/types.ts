export interface ExifInfo {
  camera: string;
  lens?: string;
  iso?: number;
  aperture?: string;
  shutter?: string;
  location?: string;
}
export type AssetKind = "photo" | "screenshot" | "video";
export interface PhotoAsset {
  id: string;
  uri: string;
  kind: AssetKind;
  takenAt: string; // ISO
  sizeBytes: number;
  width: number;
  height: number;
  exif?: ExifInfo;
  burstId?: string; // optional PhotoKit burst metadata; visual groups do not require it
  caption?: string;
  durationSeconds?: number; // videos only; `uri` is then a poster frame
}
export interface SimilarGroup {
  id: string;
  assets: PhotoAsset[];
}
export interface SimilarScanDiagnostics {
  assetCount: number;
  comparisons: number;
  matchedPairs: number;
  nearestDistance: number | null;
  threshold: number;
}
export interface SimilarScanResult {
  groups: SimilarGroup[];
  diagnostics: SimilarScanDiagnostics | null;
}
/** Implement this with a Capacitor photo library plugin for native builds. */
export interface PhotoLibraryProvider {
  readonly name: string;
  requestPermission(): Promise<boolean>;
  getOnThisDay(date: Date): Promise<PhotoAsset[]>;
  getScreenshots(limit: number, options?: { excludeIds?: string[]; date?: Date }): Promise<PhotoAsset[]>;
  /** Matching month/day across years up to date's year; limit applies per exact day. Never mix years in a group. */
  getSimilarGroups(limit: number, date?: Date): Promise<SimilarGroup[]>;
  getSimilarScan?(limit: number, date?: Date): Promise<SimilarScanResult>;
  /** Similar video takes, same date rules as getSimilarGroups. Optional so custom providers keep working. */
  getSimilarVideos?(limit: number, date?: Date): Promise<SimilarScanResult>;
  /** Resolve playable media only after the user asks to play a video. */
  getVideoSource?(id: string): Promise<string>;
  /** `unavailable`: requested IDs that are already gone or that the device refuses to delete; never retry them. */
  deleteAssets(ids: string[]): Promise<{ deleted: string[]; freedBytes: number; unavailable?: string[] }>;
}
