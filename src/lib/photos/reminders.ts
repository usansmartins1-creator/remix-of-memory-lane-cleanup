import { Capacitor, registerPlugin } from "@capacitor/core";
import { formatBytes } from "./metrics";
import { keptScreenshotIds, savingsEstimate, unreviewedGroups } from "./cleanup-state";
import { getPhotoProvider } from "./service";

const KEY = "rewind.reminder.v1";
interface ReminderBridge {
  scheduleReminder(options: { body: string; hour: number; minute: number; skipToday: boolean; days: number }): Promise<{ enabled: boolean }>;
  cancelReminder(): Promise<void>;
  recordAppVisit(): Promise<void>;
}
const bridge = registerPlugin<ReminderBridge>("RewindPhotos");
export const reminderEnabled = () => localStorage.getItem(KEY) === "on";
export const nativeRemindersSupported = () => Capacitor.isNativePlatform();

export function reminderBody(bytes: number) {
  return bytes > 0
    ? `Today's memories are waiting. Clean up to save ~${formatBytes(bytes)} (last scan estimate).`
    : "Today's memories are waiting. Take a look and try a quick cleanup.";
}

export async function setDailyReminder(enabled: boolean) {
  if (!nativeRemindersSupported()) throw new Error("Daily reminders are available in the iPhone app.");
  if (!enabled) {
    await bridge.cancelReminder();
    localStorage.removeItem(KEY);
    return false;
  }
  // Cancel today's alert immediately, before a potentially slow or failed scan.
  await bridge.recordAppVisit();
  const p = getPhotoProvider();
  const today = new Date();
  const [shots, groups] = await Promise.all([
    p.getScreenshots(100, { date: today, excludeIds: keptScreenshotIds() }),
    p.getSimilarGroups(30, today).then(unreviewedGroups),
  ]);
  const result = await bridge.scheduleReminder({ body: reminderBody(savingsEstimate(shots, groups)), hour: 18, minute: 0, skipToday: true, days: 60 });
  if (!result.enabled) {
    localStorage.removeItem(KEY);
    throw new Error("Notifications are off. Allow Memory Lane notifications in iPhone Settings, then try again.");
  }
  localStorage.setItem(KEY, "on");
  return true;
}

/** Opening any screen counts as today's visit: reschedule from tomorrow. */
export async function refreshDailyReminder() {
  if (nativeRemindersSupported() && reminderEnabled()) await setDailyReminder(true);
}