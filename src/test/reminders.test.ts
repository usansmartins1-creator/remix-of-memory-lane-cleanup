import { beforeEach, describe, expect, it, vi } from "vitest";
import { reminderBody, reminderEnabled, setDailyReminder, refreshDailyReminder } from "@/lib/photos/reminders";
import { keptScreenshotIds } from "@/lib/photos/cleanup-state";

const api = vi.hoisted(() => ({
  native: vi.fn(() => true),
  scheduleReminder: vi.fn().mockResolvedValue({ enabled: true }),
  recordAppVisit: vi.fn().mockResolvedValue(undefined),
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
    expect(api.scheduleReminder).toHaveBeenCalledWith({ hour: 18, minute: 0, skipToday: true, days: 60, body: expect.any(String) });
    expect(api.getScreenshots).toHaveBeenCalledWith(100, { date: expect.any(Date), excludeIds: keptScreenshotIds() });
    expect(api.getSimilarGroups).toHaveBeenCalledWith(30, expect.any(Date));
    expect(reminderEnabled()).toBe(true);
  });

  it("invites the user to today's memories with the storage they can save", () => {
    expect(reminderBody(5 * 1024 * 1024)).toBe("Today's memories are waiting. Clean up to save ~5.0 MB (last scan estimate).");
  });

  it("cancels today's notification before scanning, even if photos fail to load", async () => {
    localStorage.setItem("rewind.reminder.v1", "on");
    api.getScreenshots.mockRejectedValueOnce(new Error("Photos unavailable"));
    await expect(refreshDailyReminder()).rejects.toThrow("Photos unavailable");
    expect(api.recordAppVisit).toHaveBeenCalledOnce();
    expect(api.recordAppVisit.mock.invocationCallOrder[0]).toBeLessThan(api.getScreenshots.mock.invocationCallOrder[0]!);
    expect(api.scheduleReminder).not.toHaveBeenCalled();
  });

  it("refreshes only future-day reminders after a visit when opted in", async () => {
    localStorage.setItem("rewind.reminder.v1", "on");
    await refreshDailyReminder();
    expect(api.recordAppVisit).toHaveBeenCalledOnce();
    expect(api.scheduleReminder).toHaveBeenCalledWith(expect.objectContaining({ skipToday: true, hour: 18, days: 60 }));
  });

  it("does not schedule reminders for users who have not opted in", async () => {
    await refreshDailyReminder();
    expect(api.scheduleReminder).not.toHaveBeenCalled();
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