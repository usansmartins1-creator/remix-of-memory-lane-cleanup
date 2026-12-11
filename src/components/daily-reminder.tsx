import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { nativeRemindersSupported, reminderEnabled, refreshDailyReminder, setDailyReminder } from "@/lib/photos/reminders";

export function DailyReminder() {
  const [native, setNative] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setNative(nativeRemindersSupported());
    setEnabled(reminderEnabled());
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      void refreshDailyReminder().catch((e: unknown) => {
        setEnabled(reminderEnabled());
        setError(e instanceof Error ? e.message : "Couldn't refresh the reminder.");
      });
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  if (!native) return null;
  const toggle = async () => {
    setBusy(true); setError("");
    try { setEnabled(await setDailyReminder(!enabled)); }
    catch (e: unknown) { setError(e instanceof Error ? e.message : "Update the iPhone app from Xcode to enable reminders."); }
    finally { setBusy(false); }
  };
  return <section className="mt-6 border-y border-border py-5">
    <div className="flex items-center gap-3"><Bell className="h-5 w-5 shrink-0 text-primary" /><div className="min-w-0 flex-1"><h2 className="font-semibold">Daily reminder</h2><p className="text-sm text-muted-foreground">6:00 PM · {enabled ? "On" : "Off"}</p></div><Button variant="outline" disabled={busy} onClick={toggle}>{busy ? "Saving…" : enabled ? "Turn off" : "Enable"}</Button></div>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </section>;
}