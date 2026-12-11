import { Capacitor, registerPlugin } from "@capacitor/core";
import { formatBytes } from "./metrics";
import { keptScreenshotIds, savingsEstimate } from "./cleanup-state";
import { getPhotoProvider } from "./service";

const KEY = "rewind.reminder.v1";
interface ReminderBridge {
  scheduleReminder(options: { body: string; hour: number; minute: number }): Promise<{ enabled: boolean }>;
  cancelReminder(): Promise<void>;
}
const bridge = registerPlugin<ReminderBridge>("RewindPhotos");
export const reminderEnabled = () => localStorage.getItem(KEY) === "on";
export const nativeRemindersSupported = () => Capacitor.isNativePlatform();

export function reminderBody(bytes: number, scannedAt: Date) {
  const date = scannedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `Time for today's cleanup. Up to ${formatBytes(bytes)} to review, estimated from your ${date} scan. Open Memory Lane for today's total.`;
}

export async function setDailyReminder(enabled: boolean) {
  if (!nativeRemindersSupported()) throw new Error("Daily reminders are available in the iPhone app.");
  if (!enabled) {
    await bridge.cancelReminder();
    localStorage.removeItem(KEY);
    return false;
  }
  const p = getPhotoProvider();
  const today = new Date();
  const [shots, groups] = await Promise.all([
    p.getScreenshots(100, { date: today, excludeIds: keptScreenshotIds() }),
    p.getSimilarGroups(30, today),
  ]);
  const result = await bridge.scheduleReminder({ body: reminderBody(savingsEstimate(shots, groups), today), hour: 18, minute: 0 });
  if (!result.enabled) {
    localStorage.removeItem(KEY);
    throw new Error("Notifications are off. Allow Memory Lane notifications in iPhone Settings, then try again.");
  }
  localStorage.setItem(KEY, "on");
  return true;
}

export async function refreshDailyReminder() {
  if (nativeRemindersSupported() && reminderEnabled()) await setDailyReminder(true);
}