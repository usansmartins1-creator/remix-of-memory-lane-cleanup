import { MockPhotoProvider } from "./mock-provider";
import type { PhotoLibraryProvider } from "./types";

let provider: PhotoLibraryProvider | null = null;

/** Swap in a native provider (e.g. Capacitor Media plugin) at app start via setPhotoProvider. */
export function setPhotoProvider(p: PhotoLibraryProvider) { provider = p; }
export function getPhotoProvider(): PhotoLibraryProvider {
  if (!provider) provider = new MockPhotoProvider();
  return provider;
}
export * from "./types";
