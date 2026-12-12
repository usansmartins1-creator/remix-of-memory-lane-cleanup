import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Flame, HardDrive, Sparkles, Trash2, Play, ChevronRight, Home, Layers, Images } from "lucide-react";
import { getPhotoProvider, type PhotoAsset } from "@/lib/photos/service";
import { currentStreak, formatBytes } from "@/lib/photos/metrics";
import { useMetrics } from "@/lib/photos/use-metrics";
import { Button } from "@/components/ui/button";
import { DailyReminder } from "@/components/daily-reminder";
import { keptScreenshotIds, unreviewedGroups } from "@/lib/photos/cleanup-state";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Memory Lane — Today in your photos" },
    { name: "description", content: "Your daily memory reel and a quick camera roll cleanup." },
    { property: "og:title", content: "Memory Lane — Today in your photos" },
    { property: "og:description", content: "Your daily memory reel and a quick camera roll cleanup." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: HomePage,
});

function HomePage() {
  const { metrics } = useMetrics();
  const [memories, setMemories] = useState<PhotoAsset[]>([]);
  const [counts, setCounts] = useState<{ ss: number; groups: number } | null>(null);
  const [libraryName, setLibraryName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const p = getPhotoProvider();
    setLibraryName(p.name);
    setLoading(true);
    setError("");
    // Show memories as soon as they arrive; the slower cleanup scan fills in its counts afterwards.
    p.getOnThisDay(new Date())
      .then((m) => { if (active) setMemories(m); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Your photo library couldn't be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    setCounts(null);
    Promise.all([p.getScreenshots(10, { date: new Date(), excludeIds: keptScreenshotIds() }), p.getSimilarGroups(30)])
      .then(([s, g]) => { if (active) setCounts({ ss: s.length, groups: unreviewedGroups(g).length }); })
      .catch(() => { if (active) setCounts({ ss: 0, groups: 0 }); });
    return () => { active = false; };
  }, [attempt]);
  const cover = memories.at(-1);

  const weekday = new Date().toLocaleDateString(undefined, { weekday: "long" });
  const dayLabel = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long" });
  const coverYear = cover ? new Date(cover.takenAt).getFullYear() : 0;
  const memoryYears = memories.map((m) => new Date(m.takenAt).getFullYear());
  const firstYear = memoryYears.length ? Math.min(...memoryYears) : 0;
  const lastYear = memoryYears.length ? Math.max(...memoryYears) : 0;
  const yearSpan = memoryYears.length ? (firstYear === lastYear ? `${firstYear}` : `${firstYear}–${lastYear}`) : "";

  return (
    <main className="safe-page mx-auto min-h-screen max-w-md px-5 pb-32">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">{weekday} · Memory Lane</p>
        <h1 className="font-display text-4xl font-bold">{dayLabel}</h1>
      </header>

      {loading || error || !cover ? (
        <section className="glow-card flex min-h-64 flex-col items-start justify-center gap-3 rounded-[2rem] p-6">
          <Sparkles className="h-6 w-6 text-primary" />
          <h2 className="font-display text-2xl font-bold">{loading ? "Loading your photos…" : error ? "Connect your photos" : "No memories on this day"}</h2>
          <p className="text-sm text-muted-foreground">{error || (loading ? "" : "No accessible photos from this date in past years.")}</p>
          {error && <Button onClick={() => setAttempt((a) => a + 1)}>Try again</Button>}
        </section>
      ) : <Link to="/memories" className="glow-card group block rounded-[2rem] p-3 pb-5">
        <div className="relative aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-muted">
          <img src={cover.uri} alt="" className="kb-a absolute inset-0 h-full w-full object-cover" />
          <span className="glass absolute left-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-foreground">From your library</span>
          <span className="glass absolute right-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-foreground">{memories.length} photos</span>
          <span aria-hidden className="absolute inset-x-0 bottom-4 text-center font-display text-8xl font-extrabold text-photo-foreground/45">{coverYear}</span>
        </div>
        <div className="px-3 pt-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition group-hover:scale-105"><Play className="h-5 w-5 fill-current" /></span>
              <div className="min-w-0"><p className="truncate font-bold">Play memory story</p><p className="text-xs text-muted-foreground">{yearSpan}</p></div>
            </div>
            <div className="flex shrink-0 items-center -space-x-3">
              {memories.slice(0, 2).map((m) => <img key={m.id} src={m.uri} alt="" loading="lazy" className="h-9 w-9 rounded-full border-2 border-card object-cover" />)}
              {memories.length > 2 && <span className="grid h-9 w-9 place-items-center rounded-full border-2 border-card bg-secondary text-[11px] font-bold text-primary">+{memories.length - 2}</span>}
            </div>
          </div>
        </div>
      </Link>}

      <section className="mt-6 grid grid-cols-3 gap-3">
        <Stat icon={<Flame className="h-4 w-4 text-primary" />} value={`${currentStreak(metrics)}`} label="day streak" />
        <Stat icon={<Trash2 className="h-4 w-4 text-destructive" />} value={`${metrics.cleanedCount}`} label="cleaned" />
        <Stat icon={<HardDrive className="h-4 w-4 text-primary" />} value={formatBytes(metrics.freedBytes)} label="freed" />
      </section>

      {!loading && !error && <>
        <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Cleanup tasks</p>
        <Link to="/cleanup" className="glass mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-3xl border border-border p-5 transition hover:border-primary">
          <div className="min-w-0">
            <h3 className="font-display text-xl font-bold">Today's 5-min cleanup</h3>
            <p className="text-sm text-muted-foreground">{counts ? `${counts.ss} screenshots · ${counts.groups} similar groups` : "Checking your library…"}</p>
          </div>
          <ChevronRight className="h-6 w-6 shrink-0 text-muted-foreground" />
        </Link>
      </>}
      <DailyReminder />
      {libraryName && <p className="mt-6 text-center text-xs text-muted-foreground">Library: {libraryName}</p>}

      <nav aria-label="Main" className="glass safe-dock fixed left-1/2 z-20 grid w-[min(22rem,calc(100%-2.5rem))] -translate-x-1/2 grid-cols-3 rounded-full border border-border py-2 shadow-lg">
        <Link to="/" className="flex flex-col items-center gap-0.5 text-xs font-semibold text-primary"><Home className="h-5 w-5" />Today</Link>
        <Link to="/cleanup" className="flex flex-col items-center gap-0.5 text-xs font-semibold text-muted-foreground"><Layers className="h-5 w-5" />Cleanup</Link>
        <Link to="/memories" className="flex flex-col items-center gap-0.5 text-xs font-semibold text-muted-foreground"><Images className="h-5 w-5" />Memories</Link>
      </nav>
    </main>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="glass rounded-2xl border border-border p-4">
      {icon}
      <p className="mt-2 font-display text-xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
