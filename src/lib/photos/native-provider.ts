import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PhotoAsset, PhotoLibraryProvider, SimilarGroup, SimilarScanDiagnostics, SimilarScanResult } from "./types";
import { reviewedGroupIds, unreviewedGroups } from "./cleanup-state";

export interface NativePhotosBridge {
  requestPermission(): Promise<{ status: "authorized" | "limited" | "denied" }>;
  getOnThisDay(options: { date: string }): Promise<{ assets: PhotoAsset[] }>;
  getScreenshots(options: { limit: number; excludeIds?: string[]; date?: string }): Promise<{ assets: PhotoAsset[] }>;
  getSimilarGroups(options: { limit: number; date: string; excludeIds?: string[] }): Promise<{ groups: SimilarGroup[]; diagnostics?: SimilarScanDiagnostics }>;
  getSimilarVideos(options: { limit: number; date: string; excludeIds?: string[] }): Promise<{ groups: SimilarGroup[]; diagnostics?: SimilarScanDiagnostics }>;
  getVideoSource(options: { id: string }): Promise<{ url: string }>;
  deleteAssets(options: { ids: string[] }): Promise<{ deleted: string[]; freedBytes: number; unavailable?: string[] }>;
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export class NativePhotoProvider implements PhotoLibraryProvider {
  readonly name = "iPhone photo library";
  private permission: Promise<boolean> | null = null;

  constructor(private readonly bridge: NativePhotosBridge = registerPlugin<NativePhotosBridge>("RewindPhotos")) {}

  async requestPermission() {
    if (!this.permission) {
      this.permission = this.bridge.requestPermission().then(({ status }) => status === "authorized" || status === "limited");
    }
    try {
      const allowed = await this.permission;
      if (!allowed) this.permission = null;
      return allowed;
    } catch {
      this.permission = null;
      throw new Error("The iOS photo connection is missing. Your wrapper needs the RewindPhotos plugin and a new installation.");
    }
  }

  private async requirePermission() {
    if (!(await this.requestPermission())) {
      throw new Error("Photo access is off. Allow Memory Lane access in iPhone Settings → Apps → Memory Lane → Photos, then try again.");
    }
  }

  async getOnThisDay(date: Date) {
    await this.requirePermission();
    return (await this.bridge.getOnThisDay({ date: localDate(date) })).assets;
  }
  async getScreenshots(limit: number, options?: { excludeIds?: string[]; date?: Date }) {
    await this.requirePermission();
    return (await this.bridge.getScreenshots({ limit, ...(options?.excludeIds ? { excludeIds: options.excludeIds } : {}), ...(options?.date ? { date: localDate(options.date) } : {}) })).assets;
  }
  async getSimilarScan(limit: number, date = new Date()): Promise<SimilarScanResult> {
    await this.requirePermission();
    const excluded = reviewedGroupIds();
    const result = await this.bridge.getSimilarGroups({ limit, date: localDate(date), ...(excluded.length ? { excludeIds: excluded } : {}) });
    return { groups: unreviewedGroups(result.groups), diagnostics: result.diagnostics ?? null };
  }
  async getSimilarVideos(limit: number, date = new Date()): Promise<SimilarScanResult> {
    await this.requirePermission();
    const excluded = reviewedGroupIds();
    const result = await this.bridge.getSimilarVideos({ limit, date: localDate(date), ...(excluded.length ? { excludeIds: excluded } : {}) });
    return { groups: unreviewedGroups(result.groups), diagnostics: result.diagnostics ?? null };
  }
  async getSimilarGroups(limit: number, date = new Date()) {
    return (await this.getSimilarScan(limit, date)).groups;
  }
  async getVideoSource(id: string) {
    await this.requirePermission();
    const { url } = await this.bridge.getVideoSource({ id });
    return Capacitor.convertFileSrc(url);
  }
  async deleteAssets(ids: string[]) {
    if (!ids.length) return { deleted: [], freedBytes: 0 };
    await this.requirePermission();
    // PhotoKit displays Apple's confirmation. Never record a deletion before it succeeds.
    return this.bridge.deleteAssets({ ids: [...new Set(ids)] });
  }
}