import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Heart, Trash2, Flame, HardDrive, Layers, Images, ChevronRight, Film } from "lucide-react";
import { getPhotoProvider, scanSimilarPhotos, scanSimilarVideos, type PhotoAsset, type SimilarGroup, type SimilarScanDiagnostics } from "@/lib/photos/service";
import { formatBytes } from "@/lib/photos/metrics";
import { useMetrics } from "@/lib/photos/use-metrics";
import { Button } from "@/components/ui/button";
import { EXTRA_SCREENSHOTS, keptScreenshotIds, rememberScreenshot, similarDays, rememberGroup, pendingGroupDeletionIds, confirmGroupDeletions, discardPendingGroupDeletions } from "@/lib/photos/cleanup-state";
import { refreshDailyReminder } from "@/lib/photos/reminders";
import { SimilarPicker } from "@/components/similar-picker";

export const Route = createFileRoute("/cleanup")({
  head: () => ({ meta: [
    { title: "Daily Cleanup — Memory Lane" },
    { name: "description", content: "Swipe through screenshots and pick the best of similar photos and videos." },
    { property: "og:title", content: "Daily Cleanup — Memory Lane" },
    { property: "og:description", content: "Swipe through screenshots and pick the best of similar photos." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Cleanup,
});

type Step = "choose" | "screenshots" | "screenshot-review" | "similar" | "done";

export function Cleanup() {
  const { metrics, record } = useMetrics();
  const [step, setStep] = useState<Step>("choose");
  const [choice, setChoice] = useState<"screenshots" | "similar" | "videos" | null>(null);
  const videos = choice === "videos";
  const things = videos ? "videos" : "photos";
  const [shots, setShots] = useState<PhotoAsset[]>([]);
  const [groups, setGroups] = useState<SimilarGroup[]>([]);
  const [scanDiagnostics, setScanDiagnostics] = useState<SimilarScanDiagnostics | null>(null);
  const [toDelete, setToDelete] = useState<PhotoAsset[]>([]);
  const [result, setResult] = useState<{ count: number; bytes: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [day, setDay] = useState<Date | null>(null);
  const [screenshotsOnly, setScreenshotsOnly] = useState(false);
  const [batch, setBatch] = useState(0);
  const [emptyBatch, setEmptyBatch] = useState(false);
  const reviewed = useRef(new Set<string>());
  const pendingShots = useRef<PhotoAsset[]>([]);
  const [shotsRemoved, setShotsRemoved] = useState({ count: 0, bytes: 0 });
  const busy = useRef(false);
  const [stuck, setStuck] = useState(false);
  const [unavailableCount, setUnavailableCount] = useState(0);

  useEffect(() => {
    if (!choice) return;
    const p = getPhotoProvider();
    let active = true;
    const today = new Date();
    setDay(today); setLoading(true); setError("");
    setScreenshotsOnly(choice === "screenshots");
    const load = async () => {
      if (choice === "screenshots") {
        const s = await p.getScreenshots(10, { date: today, excludeIds: keptScreenshotIds() });
        if (active) { setShots(s); setEmptyBatch(!s.length); setStep(s.length ? "screenshots" : "screenshot-review"); }
      } else {
        const scan = await (choice === "videos" ? scanSimilarVideos : scanSimilarPhotos)(p, 30, today);
        if (active) openGroupDay(similarDays(scan.groups).flatMap((entry) => entry.groups), scan.diagnostics);
      }
    };
    void load()
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Your photos couldn't be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt, choice]);

  // An empty scan is already a checkpoint unless earlier deletions still need confirmation.
  const openGroupDay = (nextGroups: SimilarGroup[], diagnostics: SimilarScanDiagnostics | null) => {
    setGroups(nextGroups); setScanDiagnostics(diagnostics); setStuck(false);
    if (!nextGroups.length && !pendingGroupDeletionIds().length) {
      setResult({ count: 0, bytes: 0 }); setStep("done");
    } else { setStep("similar"); }
  };

  const reviewGroup = (group: SimilarGroup, kept: Set<string>) => {
    try { rememberGroup(group, kept); return true; }
    catch { setError("Your choices couldn't be saved. Please try again before continuing."); return false; }
  };

  const decide = (asset: PhotoAsset, keep: boolean) => {
    reviewed.current.add(asset.id);
    if (keep) {
      try { rememberScreenshot(asset.id); }
      catch { setError("This iPhone couldn't save your keep choice. It may appear again after you close Memory Lane."); }
    } else { pendingShots.current.push(asset); setToDelete((items) => [...items, asset]); }
  };

  // Ask iOS to delete right after the last screenshot is swiped, not later on Finish.
  const deckFinished = async () => {
    setStep("screenshot-review");
    const batchItems = pendingShots.current;
    if (!batchItems.length || busy.current) return;
    busy.current = true; setSaving(true); setError("");
    try {
      const res = await getPhotoProvider().deleteAssets(batchItems.map((a) => a.id));
      if (res.deleted.length) record(res.deleted.length, res.freedBytes);
      setShotsRemoved((s) => ({ count: s.count + res.deleted.length, bytes: s.bytes + res.freedBytes }));
      const gone = new Set([...res.deleted, ...(res.unavailable ?? [])]);
      pendingShots.current = batchItems.filter((a) => !gone.has(a.id));
      setUnavailableCount((n) => n + (res.unavailable?.length ?? 0));
      setToDelete((items) => items.filter((a) => !gone.has(a.id)));
    } catch (e: unknown) {
      setError(e instanceof Error ? `${e.message} You can try again with Finish.` : "Screenshots weren't deleted. You can try again with Finish.");
    } finally { setSaving(false); busy.current = false; }
  };

  const moreScreenshots = async (only = screenshotsOnly) => {
    if (busy.current) return;
    busy.current = true; setLoading(true); setError("");
    try {
      const assets = await getPhotoProvider().getScreenshots(EXTRA_SCREENSHOTS, { excludeIds: [...new Set([...keptScreenshotIds(), ...reviewed.current])] });
      setShots(assets); setBatch((n) => n + 1); setEmptyBatch(!assets.length);
      setScreenshotsOnly(only); setStep(assets.length ? "screenshots" : "screenshot-review");
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "More screenshots couldn't be loaded."); }
    finally { setLoading(false); busy.current = false; }
  };

  const finish = async (extra: PhotoAsset[]) => {
    if (busy.current) return;
    busy.current = true; setSaving(true); setError("");
    const all = [...toDelete, ...(screenshotsOnly ? extra : [])];
    try {
      const ids = [...new Set([...all.map((a) => a.id), ...(!screenshotsOnly ? pendingGroupDeletionIds() : [])])];
      const res = ids.length ? await getPhotoProvider().deleteAssets(ids) : { deleted: [], freedBytes: 0 };
      if (res.deleted.length) record(res.deleted.length, res.freedBytes);
      // Photos that are already gone or that iOS refuses to delete are settled too; retrying them can never succeed.
      const gone = new Set([...res.deleted, ...(res.unavailable ?? [])]);
      setUnavailableCount((n) => n + (res.unavailable?.length ?? 0));
      if (!screenshotsOnly) confirmGroupDeletions([...gone]);
      if (ids.some((id) => !gone.has(id))) {
        setStuck(true);
        setShotsRemoved((s) => ({ count: s.count + res.deleted.length, bytes: s.bytes + res.freedBytes }));
        setToDelete((items) => items.filter((a) => !gone.has(a.id)));
        setError("Some photos weren't removed. Your choices are saved; try finishing again.");
        return;
      }
      setResult({ count: res.deleted.length + shotsRemoved.count, bytes: res.freedBytes + shotsRemoved.bytes });
      setShotsRemoved({ count: 0, bytes: 0 }); pendingShots.current = [];
      setToDelete([]); setStuck(false); setStep("done");
      void refreshDailyReminder().catch(() => { setError("Cleanup is saved, but the daily reminder couldn't be refreshed. Open home to try again."); });
    } catch (e: unknown) {
      setStuck(true);
      setError(e instanceof Error ? e.message : "Deletion wasn't completed. No cleanup was recorded.");
    } finally { setSaving(false); busy.current = false; }
  };

  // Never leave people trapped behind photos the phone won't remove.
  const skipStuck = () => {
    if (busy.current) return;
    if (!screenshotsOnly) discardPendingGroupDeletions();
    pendingShots.current = []; setToDelete([]);
    setResult({ count: shotsRemoved.count, bytes: shotsRemoved.bytes });
    setShotsRemoved({ count: 0, bytes: 0 });
    setStuck(false); setError(""); setStep("done");
  };

  const startDay = async (target: Date) => {
    if (busy.current) return;
    busy.current = true; setLoading(true); setError("");
    try {
      const scan = await (videos ? scanSimilarVideos : scanSimilarPhotos)(getPhotoProvider(), 30, target);
      const years = similarDays(scan.groups);
      setDay(target);
      setScreenshotsOnly(false); openGroupDay(years.flatMap((entry) => entry.groups), scan.diagnostics);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "That day's photos couldn't be loaded."); }
    finally { setLoading(false); busy.current = false; }
  };
  const nextDay = day ? new Date(day) : null;
  if (nextDay) nextDay.setDate(nextDay.getDate() + 1);
  const nextDateLabel = nextDay?.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const startScreenshots = () => {
    setGroups([]); setShots([]); setError(""); setResult(null); setStuck(false);
    setUnavailableCount(0); setToDelete([]); pendingShots.current = [];
    setShotsRemoved({ count: 0, bytes: 0 }); setBatch(0); setEmptyBatch(false);
    setChoice("screenshots"); setAttempt((a) => a + 1);
  };
  const acrossYears = step === "similar" || (step === "done" && !screenshotsOnly);
  const emptyGroupDay = !screenshotsOnly && !groups.length && result?.count === 0;
  const screenshotDate = day?.toLocaleDateString("en-US", { month: "short", day: "numeric" }) ?? "today";
  const dateLabel = (day?.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(acrossYears ? {} : { year: "numeric" as const }) }) ?? "Today") + (acrossYears ? " · Across years" : "");

  return (
    <main className="safe-page mx-auto flex min-h-screen max-w-md flex-col px-5">
      <header className="mb-4 flex items-center gap-3">
        <Link to="/" aria-label="Back" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-card"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-widest text-primary">{step === "choose" ? "Make room for new memories" : dateLabel}</p>
          <h1 className="font-display text-2xl font-bold">{step === "choose" ? "Cleanup tasks" : step === "screenshots" || step === "screenshot-review" ? "Screenshots" : step === "similar" ? (videos ? "Videos to keep" : "Memories to keep") : "Cleanup complete"}</h1>
        </div>
      </header>
      {loading && <p role="status" className="py-8 text-muted-foreground">Loading your photos…</p>}
      {!loading && step === "choose" && <section className="flex flex-col gap-4 py-6">
        <p className="mb-2 text-muted-foreground">What would you like to clean up?</p>
        <button onClick={() => setChoice("similar")} className="glow-card flex items-center gap-4 rounded-3xl p-5 text-left transition active:scale-[0.98]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Layers /></span>
          <span className="min-w-0 flex-1"><span className="block font-display text-xl font-bold">Group photos</span><span className="mt-1 block text-sm text-muted-foreground">Keep your favorites from similar photos across the years.</span></span><ChevronRight className="h-5 w-5 shrink-0 text-primary" />
        </button>
        <button onClick={() => setChoice("videos")} className="glass flex items-center gap-4 rounded-3xl border border-border p-5 text-left transition active:scale-[0.98]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-secondary text-primary"><Film /></span>
          <span className="min-w-0 flex-1"><span className="block font-display text-xl font-bold">Videos</span><span className="mt-1 block text-sm text-muted-foreground">Keep the best take of similar videos across the years.</span></span><ChevronRight className="h-5 w-5 shrink-0 text-primary" />
        </button>
        <button onClick={() => setChoice("screenshots")} className="glass flex items-center gap-4 rounded-3xl border border-border p-5 text-left transition active:scale-[0.98]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-secondary text-primary"><Images /></span>
          <span className="min-w-0 flex-1"><span className="block font-display text-xl font-bold">Screenshots</span><span className="mt-1 block text-sm text-muted-foreground">Swipe to keep or delete, starting with today's.</span></span><ChevronRight className="h-5 w-5 shrink-0 text-primary" />
        </button>
      </section>}
      {error && <div role="alert" className="mb-4 border-y border-border py-4"><p className="mb-3 text-sm text-destructive">{error}</p>{!shots.length && !groups.length && step !== "done" && step !== "similar" && <Button onClick={() => setAttempt((a) => a + 1)}>Try again</Button>}{stuck && step !== "done" && <Button variant="outline" disabled={saving} onClick={skipStuck}>Skip these photos</Button>}</div>}
      {!loading && step === "screenshots" && shots.length > 0 && <SwipeDeck key={batch} items={shots} onDecide={decide} onEmpty={deckFinished} />}
      {!loading && step === "screenshot-review" && <div className="flex flex-1 flex-col items-center justify-center gap-5 py-10 text-center">
        <Check className="h-12 w-12 text-success" />
        <h2 className="font-display text-2xl font-bold">{batch === 0 ? `No more screenshots for ${screenshotDate}` : emptyBatch ? "No more screenshots" : "Screenshots reviewed"}</h2>
        <p className="text-sm text-muted-foreground">{saving ? "Removing…" : toDelete.length ? `${toDelete.length} ready to remove` : `${shotsRemoved.count} removed · ${formatBytes(shotsRemoved.bytes)}`}</p>
        <Button onClick={() => moreScreenshots()}>Clean more screenshots</Button>
        <Button variant="outline" disabled={saving} onClick={() => finish([])}>{saving ? "Removing…" : "Finish screenshots"}</Button>
      </div>}
      {!loading && step === "similar" && (groups.length ? <SimilarPicker key={groups[0]?.id} groups={groups} saving={saving} onReview={reviewGroup} onDone={finish} /> : !error && <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center"><h2 className="font-display text-2xl font-bold">Saved photos to remove</h2><p className="text-sm text-muted-foreground">{pendingGroupDeletionIds().length ? `${pendingGroupDeletionIds().length} photos from earlier choices are ready to remove.` : scanDiagnostics ? similarEmptyCopy(scanDiagnostics) : "Nothing to clean up on this date across the years."}</p>{scanDiagnostics && <p className="text-xs text-muted-foreground">Across years · Scan: {scanDiagnostics.assetCount} photos · {scanDiagnostics.comparisons} comparisons{scanDiagnostics.nearestDistance === null ? "" : ` · Closest ${scanDiagnostics.nearestDistance.toFixed(1)} (matches at ${scanDiagnostics.threshold.toFixed(1)} or below)`}</p>}<Button disabled={saving} onClick={() => finish([])}>{saving ? "Removing…" : "Remove saved photos"}</Button></div>)}
      {!loading && step === "similar" && !groups.length && error && <Button disabled={saving} onClick={() => finish([])}>Retry cleanup</Button>}
      {!loading && step === "done" && result && <div className="flex flex-1 flex-col items-center justify-center py-8 text-center animate-in fade-in zoom-in-95">
        <div className="grid h-20 w-20 place-items-center rounded-full bg-accent text-accent-foreground"><Check className="h-10 w-10" /></div>
        <h2 className="mt-5 font-display text-3xl font-bold">{!screenshotsOnly && !groups.length && !result.count ? `No similar ${things} on this day` : `${formatBytes(result.bytes)} removed`}</h2>
        {!screenshotsOnly && !groups.length && !result.count && <p className="mt-3 text-sm text-muted-foreground">{scanDiagnostics && !videos ? similarEmptyCopy(scanDiagnostics) : "Nothing to clean up on this date across the years."}</p>}
        <p className="text-muted-foreground">{result.count} items removed · {dateLabel}</p>
        {unavailableCount > 0 && <p className="mt-3 text-sm text-muted-foreground">{unavailableCount} photos were already unavailable or couldn't be deleted by iOS. They weren't counted as removed.</p>}
        <div className="mt-6 grid w-full grid-cols-2 gap-3">
          <div className="rounded-2xl bg-card p-4"><Flame className="mx-auto h-5 w-5 text-primary" /><p className="mt-1 font-display text-2xl font-bold">{metrics.streak}</p><p className="text-xs text-muted-foreground">day streak</p></div>
          <div className="rounded-2xl bg-card p-4"><HardDrive className="mx-auto h-5 w-5 text-primary" /><p className="mt-1 font-display text-2xl font-bold">{formatBytes(metrics.freedBytes)}</p><p className="text-xs text-muted-foreground">removed all-time</p></div>
        </div>
        <div className="mt-7 flex w-full flex-col gap-3">
          {!screenshotsOnly && nextDay && <Button onClick={() => startDay(nextDay)}>{emptyGroupDay ? `Clean next day's ${things}` : `Clean ${nextDateLabel} ${things}`}</Button>}
          {screenshotsOnly && <Button variant="outline" onClick={() => moreScreenshots(true)}>Clean more screenshots</Button>}
          {!emptyGroupDay && !screenshotsOnly && <Button variant="outline" onClick={startScreenshots}>Clean screenshots</Button>}
        </div>
        <Link to="/" className="mt-7 text-sm font-semibold text-primary">Back home</Link>
      </div>}
    </main>
  );
}

function similarEmptyCopy(scan: SimilarScanDiagnostics): string {
  if (scan.assetCount === 0) return "No accessible ordinary photos were found on this month and day across the years. Screenshots are excluded.";
  if (scan.comparisons === 0) return `${scan.assetCount} accessible photos were found across the years, but no individual day had two photos to compare.`;
  return `${scan.assetCount} accessible photos were checked within their individual dates, but no pair met the visual match cutoff.`;
}

function SwipeDeck({ items, onDecide, onEmpty }: { items: PhotoAsset[]; onDecide: (a: PhotoAsset, keep: boolean) => void; onEmpty: () => void }) {
  const [idx, setIdx] = useState(0);
  const [dx, setDx] = useState(0);
  const [fly, setFly] = useState<0 | 1 | -1>(0);
  const start = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deciding = useRef(false);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const cur = items[idx];

  const emptied = useRef(false);
  useEffect(() => { if (items.length && idx >= items.length && !emptied.current) { emptied.current = true; onEmpty(); } }, [idx, items.length, onEmpty]);

  const decide = (keep: boolean) => {
    if (!cur || deciding.current) return;
    deciding.current = true;
    onDecide(cur, keep);
    setFly(keep ? 1 : -1);
    timer.current = setTimeout(() => { setIdx((i) => i + 1); setDx(0); setFly(0); deciding.current = false; }, 250);
  };
  const offset = fly ? fly * 600 : dx;

  return (
    <div className="flex flex-1 flex-col">
      <p className="mb-3 text-sm text-muted-foreground">Swipe right to keep, left to delete · {Math.max(0, items.length - idx)} left</p>
      <div className="relative flex-1 select-none" style={{ minHeight: 460 }}>
        {items.slice(idx, idx + 3).reverse().map((a) => {
          const top = a.id === cur?.id;
          const depth = items.indexOf(a) - idx;
          return (
            <div key={a.id}
              className="absolute inset-0 touch-none overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
              style={{ transform: top ? `translateX(${offset}px) rotate(${offset / 18}deg)` : `scale(${1 - depth * 0.05}) translateY(${depth * 14}px)`, transition: start.current !== null && top ? "none" : "transform 250ms ease" }}
              onPointerDown={top ? (e) => { start.current = e.clientX; (e.target as HTMLElement).setPointerCapture(e.pointerId); } : undefined}
              onPointerMove={top ? (e) => start.current !== null && setDx(e.clientX - start.current) : undefined}
              onPointerCancel={top ? () => { start.current = null; setDx(0); } : undefined}
              onPointerUp={top ? () => { start.current = null; if (Math.abs(dx) > 100) decide(dx > 0); else setDx(0); } : undefined}
            >
              <img src={a.uri} alt="Screenshot" draggable={false} className="h-full w-full object-contain" />
              <div className="absolute inset-x-0 bottom-0 bg-scrim p-3 text-xs text-photo-foreground">{new Date(a.takenAt).toLocaleString()} · {formatBytes(a.sizeBytes)}</div>
              {top && offset > 30 && <span className="absolute left-5 top-5 rounded-lg border-2 border-accent px-3 py-1 font-bold text-accent">KEEP</span>}
              {top && offset < -30 && <span className="absolute right-5 top-5 rounded-lg border-2 border-destructive px-3 py-1 font-bold text-destructive">DELETE</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex justify-center gap-6">
        <Button variant="secondary" size="icon" aria-label="Delete" onClick={() => decide(false)} className="grid h-16 w-16 place-items-center rounded-full bg-card text-destructive"><Trash2 /></Button>
        <Button variant="secondary" size="icon" aria-label="Keep" onClick={() => decide(true)} className="grid h-16 w-16 place-items-center rounded-full bg-card text-primary"><Heart /></Button>
      </div>
    </div>
  );
}

