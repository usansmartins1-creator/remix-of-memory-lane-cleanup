import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Flame, HardDrive, Sparkles, Trash2, Play, ChevronRight } from "lucide-react";
import { getPhotoProvider, type PhotoAsset } from "@/lib/photos/service";
import { currentStreak, formatBytes } from "@/lib/photos/metrics";
import { useMetrics } from "@/lib/photos/use-metrics";
import { Button } from "@/components/ui/button";
import { DailyReminder } from "@/components/daily-reminder";
import { keptScreenshotIds } from "@/lib/photos/cleanup-state";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Rewind — Today in your photos" },
    { name: "description", content: "Your daily memory reel and a quick camera roll cleanup." },
    { property: "og:title", content: "Rewind — Today in your photos" },
    { property: "og:description", content: "Your daily memory reel and a quick camera roll cleanup." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Home,
});

function Home() {
  const { metrics } = useMetrics();
  const [memories, setMemories] = useState<PhotoAsset[]>([]);
  const [counts, setCounts] = useState({ ss: 0, groups: 0 });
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
    Promise.all([p.getOnThisDay(new Date()), p.getScreenshots(10, { date: new Date(), excludeIds: keptScreenshotIds() }), p.getSimilarGroups(30)])
      .then(([m, s, g]) => { if (active) { setMemories(m); setCounts({ ss: s.length, groups: g.length }); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Your photo library couldn't be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);
  const today = new Date().toLocaleDateString(undefined, { month: "long", day: "numeric" });
  const years = new Set(memories.map((m) => new Date(m.takenAt).getFullYear())).size;
  const cover = memories.at(-1);

  return (
    <main className="safe-page mx-auto min-h-screen max-w-md px-5">
      <header className="mb-6">
        <p className="text-sm uppercase tracking-[0.2em] text-muted-foreground">{today}</p>
        <h1 className="font-display text-4xl font-bold">Rewind</h1>
      </header>

      {loading || error || !cover ? (
        <section className="flex min-h-64 flex-col items-start justify-center gap-3 border-y border-border py-8">
          <Sparkles className="h-6 w-6 text-primary" />
          <h2 className="font-display text-2xl font-bold">{loading ? "Loading your photos…" : error ? "Connect your photos" : "No memories on this day"}</h2>
          <p className="text-sm text-muted-foreground">{error || (loading ? "" : "No accessible photos from this date in past years.")}</p>
          {error && <Button onClick={() => setAttempt((a) => a + 1)}>Try again</Button>}
        </section>
      ) : <Link to="/memories" className="group relative block aspect-[4/5] overflow-hidden rounded-3xl bg-muted">
        {cover && <img src={cover.uri} alt="" className="kb-a absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-scrim via-transparent to-transparent" />
        <div className="absolute bottom-0 p-6">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground"><Sparkles className="h-3 w-3" /> On this day</span>
          <h2 className="mt-3 font-display text-3xl font-bold text-photo-foreground">{years} years of {today}</h2>
          <p className="text-sm text-photo-foreground/85">{memories.length} memories</p>
        </div>
        <div className="absolute right-5 top-5 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground transition group-hover:scale-110"><Play className="h-5 w-5 fill-current" /></div>
      </Link>}

      <section className="mt-6 grid grid-cols-3 gap-3">
        <Stat icon={<Flame className="h-4 w-4 text-primary" />} value={`${currentStreak(metrics)}`} label="day streak" />
        <Stat icon={<Trash2 className="h-4 w-4 text-destructive" />} value={`${metrics.cleanedCount}`} label="cleaned" />
        <Stat icon={<HardDrive className="h-4 w-4 text-primary" />} value={formatBytes(metrics.freedBytes)} label="freed" />
      </section>

      {!loading && !error && <Link to="/cleanup" className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-3xl border border-border bg-card p-5 transition hover:border-primary">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-widest text-primary">Daily cleanup</p>
          <h3 className="mt-1 font-display text-xl font-bold">5‑minute tidy</h3>
          <p className="text-sm text-muted-foreground">{counts.ss} screenshots · {counts.groups} similar groups</p>
        </div>
        <ChevronRight className="h-6 w-6 shrink-0 text-muted-foreground" />
      </Link>}
      <DailyReminder />
      {libraryName && <p className="mt-6 text-center text-xs text-muted-foreground">Library: {libraryName}</p>}
    </main>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      {icon}
      <p className="mt-2 font-display text-xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
