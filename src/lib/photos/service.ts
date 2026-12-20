import { MockPhotoProvider } from "./mock-provider";
import { Capacitor } from "@capacitor/core";
import { NativePhotoProvider } from "./native-provider";
import type { PhotoLibraryProvider, SimilarScanResult } from "./types";
import { unreviewedGroups } from "./cleanup-state";

let provider: PhotoLibraryProvider | null = null;

/** Swap in a native provider (e.g. Capacitor Media plugin) at app start via setPhotoProvider. */
export function setPhotoProvider(p: PhotoLibraryProvider) { provider = p; }
export function getPhotoProvider(): PhotoLibraryProvider {
  // Call from effects or event handlers, never render: native detection is client-only.
  if (!provider) setPhotoProvider(Capacitor.isNativePlatform() ? new NativePhotoProvider() : new MockPhotoProvider());
  if (!provider) throw new Error("Photo library is unavailable.");
  return provider;
}

export async function scanSimilarPhotos(p: PhotoLibraryProvider, limit: number, date: Date): Promise<SimilarScanResult> {
  const scan = p.getSimilarScan ? await p.getSimilarScan(limit, date) : { groups: await p.getSimilarGroups(limit, date), diagnostics: null };
  return { ...scan, groups: unreviewedGroups(scan.groups) };
}

/** Providers without video support simply have no takes to review. */
export async function scanSimilarVideos(p: PhotoLibraryProvider, limit: number, date: Date): Promise<SimilarScanResult> {
  const scan = p.getSimilarVideos ? await p.getSimilarVideos(limit, date) : { groups: [], diagnostics: null };
  return { ...scan, groups: unreviewedGroups(scan.groups) };
}

export * from "./types";
