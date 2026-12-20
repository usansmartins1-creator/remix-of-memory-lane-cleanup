import { beforeEach, describe, expect, it, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import { NativePhotoProvider, type NativePhotosBridge } from "@/lib/photos/native-provider";

function bridge(status: "authorized" | "limited" | "denied" = "authorized"): NativePhotosBridge {
  return {
    requestPermission: vi.fn().mockResolvedValue({ status }),
    getOnThisDay: vi.fn().mockResolvedValue({ assets: [{ id: "real-ios-photo" }] }),
    getScreenshots: vi.fn().mockResolvedValue({ assets: [] }),
    getSimilarGroups: vi.fn().mockResolvedValue({ groups: [] }),
    getSimilarVideos: vi.fn().mockResolvedValue({ groups: [] }),
    getVideoSource: vi.fn().mockResolvedValue({ url: "file:///private/video.mov" }),
    deleteAssets: vi.fn().mockResolvedValue({ deleted: ["real-ios-photo"], freedBytes: 2048 }),
  };
}

describe("native photo access", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); vi.resetModules(); });

  it("selects the iPhone library rather than dummy data on native platforms", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    const { getPhotoProvider } = await import("@/lib/photos/service");
    expect(getPhotoProvider().name).toBe("iPhone photo library");
  });

  it("keeps sample data in the browser preview", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(false);
    const { getPhotoProvider } = await import("@/lib/photos/service");
    expect(getPhotoProvider().name).toBe("Sample library (browser)");
  });

  it("reads actual bridge photos using the local calendar date", async () => {
    const api = bridge();
    const provider = new NativePhotoProvider(api);
    const assets = await provider.getOnThisDay(new Date(2026, 10, 29));
    expect(api.getOnThisDay).toHaveBeenCalledWith({ date: "2026-11-29" });
    expect(assets[0]?.id).toBe("real-ios-photo");
  });

  it("accepts the user's limited photo selection", async () => {
    const provider = new NativePhotoProvider(bridge("limited"));
    expect(await provider.requestPermission()).toBe(true);
  });

  it("passes remembered IDs and today's filter to PhotoKit before the screenshot limit", async () => {
    const api = bridge();
    await new NativePhotoProvider(api).getScreenshots(50, { excludeIds: ["kept-ios-photo"], date: new Date(2026, 11, 2) });
    expect(api.getScreenshots).toHaveBeenCalledWith({ limit: 50, excludeIds: ["kept-ios-photo"], date: "2026-12-02" });
  });

  it("scans the explicitly selected cleanup day instead of always using today", async () => {
    const api = bridge();
    await new NativePhotoProvider(api).getSimilarGroups(30, new Date(2026, 10, 27));
    expect(api.getSimilarGroups).toHaveBeenCalledWith({ limit: 30, date: "2026-11-27" });
  });

  it("passes reviewed group IDs into the native scan before its group limit", async () => {
    const { rememberGroup } = await import("@/lib/photos/cleanup-state");
    rememberGroup({ id: "old", assets: ["reviewed-a", "reviewed-b"].map((id) => ({ id, uri: "", kind: "photo", takenAt: new Date().toISOString(), sizeBytes: 1, width: 1, height: 1 })) }, new Set(["reviewed-a", "reviewed-b"]));
    const api = bridge();
    await new NativePhotoProvider(api).getSimilarGroups(1, new Date(2026, 11, 12));
    expect(api.getSimilarGroups).toHaveBeenCalledWith({ date: "2026-12-12", limit: 1, excludeIds: ["reviewed-a", "reviewed-b"] });
  });

  it("scans videos for the selected day through their own bridge call", async () => {
    const api = bridge();
    await new NativePhotoProvider(api).getSimilarVideos(30, new Date(2026, 11, 20));
    expect(api.getSimilarVideos).toHaveBeenCalledWith({ limit: 30, date: "2026-12-20" });
    expect(api.getSimilarGroups).not.toHaveBeenCalled();
  });

  it("preserves native diagnostics when a day has no matching groups", async () => {
    const api = bridge();
    const diagnostics = { assetCount: 42, comparisons: 120, matchedPairs: 0, nearestDistance: 12.4, threshold: 10 };
    vi.mocked(api.getSimilarGroups).mockResolvedValue({ groups: [], diagnostics });
    const result = await new NativePhotoProvider(api).getSimilarScan(30, new Date(2026, 11, 4));
    expect(result).toEqual({ groups: [], diagnostics });
  });
  it("loads playable video only on request and checks photo permission", async () => {
    const api = bridge();
    const provider = new NativePhotoProvider(api);
    await provider.getSimilarVideos(30);
    expect(api.getVideoSource).not.toHaveBeenCalled();
    expect(await provider.getVideoSource("real-video")).toBe(Capacitor.convertFileSrc("file:///private/video.mov"));
    expect(api.getVideoSource).toHaveBeenCalledWith({ id: "real-video" });
    const denied = bridge("denied");
    await expect(new NativePhotoProvider(denied).getVideoSource("real-video")).rejects.toThrow("Photo access is off");
    expect(denied.getVideoSource).not.toHaveBeenCalled();
  });

  it("preserves separate Dec 5 2024 and Dec 5 2023 native groups", async () => {
    const api = bridge();
    const groups = [2024, 2023].map((year) => ({
      id: `similar-${year}`,
      assets: Array.from({ length: 5 }, (_, i) => ({
        id: `${year}-${i}`, uri: "data:image/jpeg;base64,sample", kind: "photo" as const,
        takenAt: new Date(year, 11, 5, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
      })),
    }));
    vi.mocked(api.getSimilarGroups).mockResolvedValue({ groups });
    expect(await new NativePhotoProvider(api).getSimilarGroups(30, new Date(2026, 11, 5))).toEqual(groups);
    expect(api.getSimilarGroups).toHaveBeenCalledWith({ date: "2026-12-05", limit: 30 });
  });

  it("requests three visual groups for today and accepts ordinary photos without burst IDs", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 30, 12));
      const api = bridge();
      const photos = ["ordinary-a", "ordinary-b"].map((id) => ({
        id, uri: `data:image/jpeg;base64,${id}`, kind: "photo" as const,
        takenAt: new Date(2026, 10, 30, 10).toISOString(), sizeBytes: 2048,
        width: 1200, height: 900,
      }));
      vi.mocked(api.getSimilarGroups).mockResolvedValue({ groups: [{ id: "similar-ordinary-a", assets: photos }] });
      const groups = await new NativePhotoProvider(api).getSimilarGroups(3);
      expect(api.getSimilarGroups).toHaveBeenCalledWith({ date: "2026-11-30", limit: 3 });
      expect(groups[0]?.assets.map((a) => a.id)).toEqual(["ordinary-a", "ordinary-b"]);
      expect(groups[0]?.assets.every((a) => a.burstId === undefined)).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("propagates visual scan failures rather than returning empty or sample groups", async () => {
    const api = bridge();
    vi.mocked(api.getSimilarGroups).mockRejectedValue(new Error("Similar photos couldn't be checked"));
    await expect(new NativePhotoProvider(api).getSimilarGroups(3)).rejects.toThrow("couldn't be checked");
  });

  it("does not load or delete photos when permission is denied", async () => {
    const api = bridge("denied");
    const provider = new NativePhotoProvider(api);
    await expect(provider.getScreenshots(10)).rejects.toThrow("Photo access is off");
    await expect(provider.deleteAssets(["real-ios-photo"])).rejects.toThrow("Photo access is off");
    expect(api.getScreenshots).not.toHaveBeenCalled();
    expect(api.deleteAssets).not.toHaveBeenCalled();
  });

  it("reports a missing native plugin instead of returning samples", async () => {
    const api = bridge();
    vi.mocked(api.requestPermission).mockRejectedValue(new Error("not implemented"));
    await expect(new NativePhotoProvider(api).getOnThisDay(new Date())).rejects.toThrow("connection is missing");
    expect(api.getOnThisDay).not.toHaveBeenCalled();
  });

  it("returns only actual deleted IDs and bytes, and propagates cancellation", async () => {
    const api = bridge();
    const provider = new NativePhotoProvider(api);
    expect(await provider.deleteAssets(["real-ios-photo", "real-ios-photo"])).toEqual({ deleted: ["real-ios-photo"], freedBytes: 2048 });
    expect(api.deleteAssets).toHaveBeenCalledWith({ ids: ["real-ios-photo"] });
    vi.mocked(api.deleteAssets).mockRejectedValue(new Error("Deletion cancelled"));
    await expect(provider.deleteAssets(["real-ios-photo"])).rejects.toThrow("Deletion cancelled");
  });
});