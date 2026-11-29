import { beforeEach, describe, expect, it, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import { NativePhotoProvider, type NativePhotosBridge } from "@/lib/photos/native-provider";

function bridge(status: "authorized" | "limited" | "denied" = "authorized"): NativePhotosBridge {
  return {
    requestPermission: vi.fn().mockResolvedValue({ status }),
    getOnThisDay: vi.fn().mockResolvedValue({ assets: [{ id: "real-ios-photo" }] }),
    getScreenshots: vi.fn().mockResolvedValue({ assets: [] }),
    getSimilarGroups: vi.fn().mockResolvedValue({ groups: [] }),
    deleteAssets: vi.fn().mockResolvedValue({ deleted: ["real-ios-photo"], freedBytes: 2048 }),
  };
}

describe("native photo access", () => {
  beforeEach(() => { vi.restoreAllMocks(); vi.resetModules(); });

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