import { MockPhotoProvider } from "./mock-provider";
import { Capacitor } from "@capacitor/core";
import { NativePhotoProvider } from "./native-provider";
import type { PhotoLibraryProvider } from "./types";

let provider: PhotoLibraryProvider | null = null;

/** Swap in a native provider (e.g. Capacitor Media plugin) at app start via setPhotoProvider. */
export function setPhotoProvider(p: PhotoLibraryProvider) { provider = p; }
export function getPhotoProvider(): PhotoLibraryProvider {
  // Call from effects or event handlers, never render: native detection is client-only.
  if (!provider) setPhotoProvider(Capacitor.isNativePlatform() ? new NativePhotoProvider() : new MockPhotoProvider());
  if (!provider) throw new Error("Photo library is unavailable.");
  return provider;
}
export * from "./types";
