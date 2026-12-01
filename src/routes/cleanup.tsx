import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Heart, Trash2, Flame, HardDrive } from "lucide-react";
import { getPhotoProvider, type PhotoAsset, type SimilarGroup } from "@/lib/photos/service";
import { canSelectMore, formatBytes, MAX_KEEP_PER_GROUP } from "@/lib/photos/metrics";
import { useMetrics } from "@/lib/photos/use-metrics";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/cleanup")({
  head: () => ({ meta: [
    { title: "Daily Cleanup — Rewind" },
    { name: "description", content: "Swipe through screenshots and pick the best of similar photos." },
    { property: "og:title", content: "Daily Cleanup — Rewind" },
    { property: "og:description", content: "Swipe through screenshots and pick the best of similar photos." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Cleanup,
});

type Step = "screenshots" | "similar" | "done";

function Cleanup() {
  const { metrics, record } = useMetrics();
  const [step, setStep] = useState<Step>("screenshots");
  const [shots, setShots] = useState<PhotoAsset[]>([]);
  const [groups, setGroups] = useState<SimilarGroup[]>([]);
  const [toDelete, setToDelete] = useState<PhotoAsset[]>([]);
  const [result, setResult] = useState<{ count: number; bytes: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const p = getPhotoProvider();
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([p.getScreenshots(10), p.getSimilarGroups(3)])
      .then(([s, g]) => { if (active) { setShots(s); setGroups(g); if (!s.length) setStep("similar"); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Your photos couldn't be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  const finish = async (extra: PhotoAsset[]) => {
    if (saving) return;
    setSaving(true);
    setError("");
    const all = [...toDelete, ...extra];
    try {
      const res = await getPhotoProvider().deleteAssets(all.map((a) => a.id));
      if (res.deleted.length) record(res.deleted.length, res.freedBytes);
      setResult({ count: res.deleted.length, bytes: res.freedBytes });
      setStep("done");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Deletion wasn't completed. No cleanup was recorded.");
    } finally { setSaving(false); }
  };

  return (
    <main className="safe-page mx-auto flex min-h-screen max-w-md flex-col px-5">
      <header className="mb-4 flex items-center gap-3">
        <Link to="/" aria-label="Back" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-card"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-widest text-primary">Step {step === "screenshots" ? 1 : step === "similar" ? 2 : 3} of 3</p>
          <h1 className="font-display text-2xl font-bold">{step === "screenshots" ? "Screenshots" : step === "similar" ? "Memories to keep" : "All clean"}</h1>
        </div>
        <span className="shrink-0 text-sm text-muted-foreground">{formatBytes(toDelete.reduce((s, a) => s + a.sizeBytes, 0))}</span>
      </header>

      {loading && <p className="py-8 text-muted-foreground">Loading your photos…</p>}
      {error && <div role="alert" className="mb-4 border-y border-border py-4"><p className="mb-3 text-sm text-destructive">{error}</p>{!shots.length && !groups.length && <Button onClick={() => setAttempt((a) => a + 1)}>Try again</Button>}</div>}
      {!loading && step === "screenshots" && shots.length > 0 && <SwipeDeck items={shots} onDecide={(a, keep) => !keep && setToDelete((d) => [...d, a])} onEmpty={() => setStep("similar")} />}
      {!loading && step === "similar" && (groups.length ? <SimilarPicker groups={groups} saving={saving} onDone={(del) => finish(del)} /> : !error && <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center"><h2 className="font-display text-2xl font-bold">No similar photos today</h2><p className="text-sm text-muted-foreground">{toDelete.length ? `${toDelete.length} screenshots ready to remove` : "Nothing to clean up today."}</p><Button disabled={saving} onClick={() => finish([])}>{saving ? "Removing…" : toDelete.length ? "Finish cleanup" : "Done"}</Button></div>)}
      {!loading && step === "similar" && !groups.length && error && toDelete.length > 0 && <Button disabled={saving} onClick={() => finish([])}>Retry cleanup</Button>}
      {step === "done" && result && (
        <div className="flex flex-1 flex-col items-center justify-center text-center animate-in fade-in zoom-in-95">
          <div className="grid h-20 w-20 place-items-center rounded-full bg-accent text-accent-foreground"><Check className="h-10 w-10" /></div>
          <h2 className="mt-5 font-display text-3xl font-bold">{formatBytes(result.bytes)} freed</h2>
          <p className="text-muted-foreground">{result.count} items removed today</p>
          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            <div className="rounded-2xl bg-card p-4"><Flame className="mx-auto h-5 w-5 text-primary" /><p className="mt-1 font-display text-2xl font-bold">{metrics.streak}</p><p className="text-xs text-muted-foreground">day streak</p></div>
            <div className="rounded-2xl bg-card p-4"><HardDrive className="mx-auto h-5 w-5 text-accent" /><p className="mt-1 font-display text-2xl font-bold">{formatBytes(metrics.freedBytes)}</p><p className="text-xs text-muted-foreground">freed all‑time</p></div>
          </div>
          <Link to="/" className="mt-8 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground">Back home</Link>
        </div>
      )}
    </main>
  );
}

function SwipeDeck({ items, onDecide, onEmpty }: { items: PhotoAsset[]; onDecide: (a: PhotoAsset, keep: boolean) => void; onEmpty: () => void }) {
  const [idx, setIdx] = useState(0);
  const [dx, setDx] = useState(0);
  const [fly, setFly] = useState<0 | 1 | -1>(0);
  const start = useRef<number | null>(null);
  const cur = items[idx];

  useEffect(() => { if (items.length && idx >= items.length) onEmpty(); }, [idx, items.length, onEmpty]);

  const decide = (keep: boolean) => {
    if (!cur || fly) return;
    setFly(keep ? 1 : -1);
    setTimeout(() => { onDecide(cur, keep); setIdx((i) => i + 1); setDx(0); setFly(0); }, 250);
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

function SimilarPicker({ groups, onDone, saving }: { groups: SimilarGroup[]; onDone: (del: PhotoAsset[]) => void; saving: boolean }) {
  const [g, setG] = useState(0);
  const [keep, setKeep] = useState<Record<string, Set<string>>>({});
  const group = groups[g];
  if (!group) return null;
  const sel = keep[group.id] ?? new Set<string>();
  const toggle = (id: string) => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id); else if (canSelectMore(next.size)) next.add(id); else return;
    setKeep({ ...keep, [group.id]: next });
  };
  const next = () => {
    if (g < groups.length - 1) return setG(g + 1);
    onDone(groups.flatMap((gr) => gr.assets.filter((a) => !(keep[gr.id]?.has(a.id)))));
  };
  const loc = group.assets[0]?.exif?.location;

  return (
    <div className="flex flex-1 flex-col">
      <p className="mb-1 text-sm text-muted-foreground">Group {g + 1} of {groups.length} · {group.assets.length} shots{loc ? ` · ${loc}` : ""}</p>
      <p className="mb-4 text-sm">Pick up to {MAX_KEEP_PER_GROUP} images to keep <span className="text-primary">({sel.size}/{MAX_KEEP_PER_GROUP})</span></p>
      <div className="grid grid-cols-3 gap-2">
        {group.assets.map((a) => {
          const on = sel.has(a.id);
          const disabled = !on && !canSelectMore(sel.size);
          return (
            <Button variant="ghost" key={a.id} onClick={() => toggle(a.id)} aria-label={`Keep photo ${group.assets.indexOf(a) + 1}`} aria-pressed={on} className={`relative h-auto w-full aspect-square overflow-hidden rounded-xl p-0 ring-2 transition ${on ? "ring-success" : "ring-transparent"} ${disabled ? "opacity-40" : ""}`}>
              <img src={a.uri} alt="" className="h-full w-full object-cover" />
              {on ? <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-success-soft text-success"><Check className="h-4 w-4 stroke-[3]" /></span>
                : sel.size > 0 && <span className="absolute inset-0 grid place-items-center bg-scrim"><Trash2 className="h-5 w-5 text-destructive" /></span>}
            </Button>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{group.assets.length - sel.size} will be deleted · {formatBytes(group.assets.filter((a) => !sel.has(a.id)).reduce((s, a) => s + a.sizeBytes, 0))}</p>
      <Button disabled={sel.size === 0 || saving} onClick={next} className="mt-auto h-auto rounded-full bg-primary py-4 font-semibold text-primary-foreground disabled:opacity-40">
        {saving ? "Removing…" : g < groups.length - 1 ? "Next group" : "Finish cleanup"}
      </Button>
    </div>
  );
}
