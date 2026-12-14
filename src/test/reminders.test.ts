import { beforeEach, describe, expect, it, vi } from "vitest";
import { reminderBody, reminderEnabled, setDailyReminder } from "@/lib/photos/reminders";
import { keptScreenshotIds } from "@/lib/photos/cleanup-state";

const api = vi.hoisted(() => ({
  native: vi.fn(() => true),
  scheduleReminder: vi.fn().mockResolvedValue({ enabled: true }),
  cancelReminder: vi.fn().mockResolvedValue(undefined),
  getScreenshots: vi.fn().mockResolvedValue([]),
  getSimilarGroups: vi.fn().mockResolvedValue([]),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: api.native }, registerPlugin: () => api }));
vi.mock("@/lib/photos/service", () => ({ getPhotoProvider: () => api }));

describe("daily iPhone reminders", () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); api.native.mockReturnValue(true); api.scheduleReminder.mockResolvedValue({ enabled: true }); });

  it("schedules the daily reminder for 6 PM using a fresh local scan", async () => {
    await setDailyReminder(true);
    expect(api.scheduleReminder).toHaveBeenCalledWith({ hour: 18, minute: 0, skipToday: true, days: 14, body: expect.any(String) });
    expect(api.getScreenshots).toHaveBeenCalledWith(100, { date: expect.any(Date), excludeIds: keptScreenshotIds() });
    expect(api.getSimilarGroups).toHaveBeenCalledWith(30, expect.any(Date));
    expect(reminderEnabled()).toBe(true);
  });

  it("invites the user to today's memories with the storage they can save", () => {
    expect(reminderBody(5 * 1024 * 1024)).toBe("Today's memories are waiting. Clean up and free up to " + "5.0 MB.");
  });

  it("does not mark reminders enabled if notification permission is denied", async () => {
    api.scheduleReminder.mockResolvedValue({ enabled: false });
    await expect(setDailyReminder(true)).rejects.toThrow();
    expect(reminderEnabled()).toBe(false);
  });

  it("cancels the scheduled notification when turned off", async () => {
    await setDailyReminder(true);
    await setDailyReminder(false);
    expect(api.cancelReminder).toHaveBeenCalledOnce();
    expect(reminderEnabled()).toBe(false);
  });

  it("does not pretend a browser has scheduled native reminders", async () => {
    api.native.mockReturnValue(false);
    await expect(setDailyReminder(true)).rejects.toThrow();
    expect(api.scheduleReminder).not.toHaveBeenCalled();
  });
});