import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Heart, Maximize2, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatBytes } from "@/lib/photos/metrics";
import type { PhotoAsset, SimilarGroup } from "@/lib/photos/types";
import { getPhotoProvider } from "@/lib/photos/service";

export function SimilarPicker({ groups, onDone, saving, onReview }: { groups: SimilarGroup[]; onDone: (del: PhotoAsset[]) => void; saving: boolean; onReview?: (group: SimilarGroup, kept: Set<string>) => boolean }) {
  const [g, setG] = useState(0);
  const [keep, setKeep] = useState<Record<string, Set<string>>>({});
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [swipeDx, setSwipeDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const swipeStart = useRef<number | null>(null);
  const [playback, setPlayback] = useState<{ id: string; url?: string; error?: string } | null>(null);
  const playbackRequest = useRef(0);
  useEffect(() => {
    playbackRequest.current++;
    setPlayback(null);
    return () => { playbackRequest.current++; };
  }, [previewIndex, g]);
  const group = groups[g];
  if (!group) return null;
  const sel = keep[group.id] ?? new Set<string>();
  const toggle = (id: string) => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setKeep({ ...keep, [group.id]: next });
  };
  const next = () => {
    if (onReview && !onReview(group, sel)) return;
    if (g < groups.length - 1) { setPreviewIndex(null); setG(g + 1); return; }
    onDone(groups.flatMap((gr) => gr.assets.filter((a) => !keep[gr.id]?.has(a.id))));
  };
  const endSwipe = (clientX: number) => {
    if (swipeStart.current === null || previewIndex === null) return;
    const dx = clientX - swipeStart.current;
    swipeStart.current = null;
    setDragging(false);
    if (dx < -50 && previewIndex < group.assets.length - 1) setPreviewIndex(previewIndex + 1);
    else if (dx > 50 && previewIndex > 0) setPreviewIndex(previewIndex - 1);
    setSwipeDx(0);
  };
  const preview = previewIndex === null ? undefined : group.assets[previewIndex];
  const previewKept = preview ? sel.has(preview.id) : false;
  const playVideo = async () => {
    if (!preview) return;
    const id = preview.id;
    const request = ++playbackRequest.current;
    setPlayback({ id });
    try {
      const provider = getPhotoProvider();
      if (!provider.getVideoSource) throw new Error("Video playback isn't supported by this photo connection.");
      const url = await provider.getVideoSource(id);
      if (request === playbackRequest.current) setPlayback({ id, url });
    } catch {
      if (request === playbackRequest.current) setPlayback({ id, error: "This video couldn't be opened. Check your connection and try again." });
    }
  };
  const activePlayback = playback?.id === preview?.id ? playback : null;
  const video = group.assets[0]?.kind === "video";
  const noun = video ? "video" : "photo";
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  const loc = group.assets[0]?.exif?.location;
  const date = group.assets[0] && new Date(group.assets[0].takenAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="flex flex-1 flex-col">
      <p className="mb-3 font-display text-lg font-bold">Pick {video ? "videos" : "images"} to keep <span className="text-primary">({sel.size} kept)</span></p>
      <div className="grid grid-cols-2 gap-3">
        {group.assets.map((a, index) => {
          const on = sel.has(a.id);
          return (
            <div key={a.id} className={`relative aspect-square overflow-hidden rounded-xl ring-2 ${on ? "ring-success" : "ring-destructive/40"}`}>
              <Button variant="ghost" onClick={() => toggle(a.id)} disabled={saving} aria-label={`Keep ${noun} ${index + 1}`} aria-pressed={on} className="h-full w-full rounded-none p-0 disabled:opacity-60">
                <img src={a.uri} alt="" className="h-full w-full object-cover" />
                {on ? (
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success shadow-sm">
                    <Check className="h-3.5 w-3.5 stroke-[3]" /> Keep
                  </span>
                ) : (
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-destructive/90 px-2 py-0.5 text-xs font-semibold text-destructive-foreground shadow-sm">
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </span>
                )}
                {video && <span className="absolute bottom-2 left-2 rounded-full bg-scrim px-2 py-0.5 text-xs font-semibold text-photo-foreground">{clock(a.durationSeconds ?? 0)} · {formatBytes(a.sizeBytes)}</span>}
              </Button>
              <Button variant="secondary" size="icon" onClick={() => setPreviewIndex(index)} aria-label={`Preview ${noun} ${index + 1}`} title={`Enlarge ${noun}`} className="absolute bottom-1 right-1 h-8 w-8 rounded-full bg-background/90 text-foreground"><Maximize2 className="h-4 w-4" /></Button>
            </div>
          );
        })}
      </div>
      <p className="my-4 text-sm text-muted-foreground">{group.assets.length - sel.size} will be deleted · {formatBytes(group.assets.filter((a) => !sel.has(a.id)).reduce((s, a) => s + a.sizeBytes, 0))}</p>
      <div className="glass mt-auto rounded-3xl border border-border p-4">
        <div className="mb-2 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-3">
          <p className="text-sm font-semibold text-primary">Group {g + 1} of {groups.length}</p>
          <p className="truncate text-right text-xs text-muted-foreground">{group.assets.length} {video ? "takes" : "shots"}{loc ? ` · ${loc}` : ""}</p>
        </div>
        <div className="mb-4 flex gap-1" role="progressbar" aria-valuemin={1} aria-valuemax={groups.length} aria-valuenow={g + 1} aria-label={`Group ${g + 1} of ${groups.length}`}>
          {groups.map((gr, i) => (
            <span key={gr.id} className={`h-1.5 min-w-0 flex-1 rounded-full transition-colors duration-300 ${i < g ? "bg-primary" : i === g ? "bg-primary/55" : "bg-border"}`} />
          ))}
        </div>
        <Button disabled={saving} onClick={next} className="h-auto w-full rounded-full py-4 font-semibold">
          {saving ? "Removing…" : g < groups.length - 1 ? "Next group" : "Finish cleanup"}
        </Button>
      </div>
      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) { setPreviewIndex(null); setSwipeDx(0); setDragging(false); swipeStart.current = null; } }}>
        <DialogContent className="safe-page inset-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-3 rounded-none border-0 px-4 shadow-none sm:rounded-none [&>button]:right-5 [&>button]:top-[calc(var(--app-safe-top)+1.5rem)]" onKeyDown={(e) => {
          if (previewIndex === null || (e.target as HTMLElement).closest("video")) return;
          if (e.key === "ArrowLeft") { e.preventDefault(); setPreviewIndex(Math.max(0, previewIndex - 1)); }
          if (e.key === "ArrowRight") { e.preventDefault(); setPreviewIndex(Math.min(group.assets.length - 1, previewIndex + 1)); }
        }}>
          <div className="shrink-0 pr-10">
            <DialogTitle className="font-display">{date}</DialogTitle>
            <DialogDescription className="mt-2">{video ? "Video" : "Photo"} {(previewIndex ?? 0) + 1} of {group.assets.length}{video && preview ? ` · ${clock(preview.durationSeconds ?? 0)} · ${formatBytes(preview.sizeBytes)}` : ""} · {sel.size} kept</DialogDescription>
          </div>
          <div
            data-testid="preview-swipe-area"
            className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest("button, video") || e.button !== 0) return;
              swipeStart.current = e.clientX;
              setDragging(true);
              try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
            }}
            onPointerMove={(e) => {
              if (swipeStart.current === null || previewIndex === null) return;
              const raw = e.clientX - swipeStart.current;
              const atEdge = (previewIndex === 0 && raw > 0) || (previewIndex === group.assets.length - 1 && raw < 0);
              setSwipeDx(atEdge ? raw * 0.25 : raw);
            }}
            onPointerUp={(e) => endSwipe(e.clientX)}
            onPointerCancel={() => { swipeStart.current = null; setSwipeDx(0); setDragging(false); }}
            onLostPointerCapture={() => { swipeStart.current = null; setSwipeDx(0); setDragging(false); }}
          >
            {preview && group.assets.map((asset, index) => (
              <img
                key={asset.id}
                src={asset.uri}
                alt={index === previewIndex ? `${video ? "Video" : "Photo"} ${index + 1}` : ""}
                aria-hidden={index !== previewIndex}
                draggable={false}
                width={asset.width}
                height={asset.height}
                fetchPriority={index === previewIndex ? "auto" : "low"}
                style={{ transform: `translateX(calc(${(index - (previewIndex ?? 0)) * 100}% + ${swipeDx}px))` }}
                className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${dragging ? "transition-none" : "transition-transform duration-300 ease-out motion-reduce:transition-none"}`}
              />
            ))}
            {video && preview && activePlayback?.url && (
              <video key={preview.id} aria-label={`Video ${(previewIndex ?? 0) + 1} playback`} src={activePlayback.url} poster={preview.uri} controls autoPlay playsInline preload="none" className="absolute inset-0 h-full w-full object-contain" onError={() => setPlayback({ id: preview.id, error: "This video couldn't be played. Try again." })} />
            )}
            <div className="pointer-events-none absolute left-3 top-3 z-10" aria-live="polite">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold shadow-sm ${previewKept ? "bg-success-soft text-success" : "bg-destructive/90 text-destructive-foreground"}`}>
                {previewKept ? <Check className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                {previewKept ? "Marked to keep" : "Marked for deletion"}
              </span>
            </div>
            {video && !activePlayback?.url && <div className="absolute flex max-w-xs flex-col items-center gap-3">
              {activePlayback?.error && <p role="alert" className="rounded-xl bg-background/95 p-3 text-center text-sm text-destructive">{activePlayback.error}</p>}
              <Button onClick={playVideo} disabled={!!activePlayback && !activePlayback.error} className="rounded-full"><Play />{activePlayback && !activePlayback.error ? "Opening video…" : "Play video"}</Button>
            </div>}
            <Button variant="secondary" size="icon" aria-label={`Previous ${noun}`} title={`Previous ${noun}`} disabled={previewIndex === 0} onClick={() => setPreviewIndex((i) => Math.max(0, (i ?? 0) - 1))} className="absolute left-0 h-10 w-10 rounded-full bg-background/90"><ChevronLeft /></Button>
            <Button variant="secondary" size="icon" aria-label={`Next ${noun}`} title={`Next ${noun}`} disabled={previewIndex === group.assets.length - 1} onClick={() => setPreviewIndex((i) => Math.min(group.assets.length - 1, (i ?? 0) + 1))} className="absolute right-0 h-10 w-10 rounded-full bg-background/90"><ChevronRight /></Button>
          </div>
          <div className="mx-auto flex w-full max-w-md shrink-0 flex-col gap-2">
            <Button variant={previewKept ? "secondary" : "default"} aria-label={`Keep this ${noun}`} aria-pressed={previewKept} disabled={saving} onClick={() => { if (preview) toggle(preview.id); }} className={previewKept ? "bg-success-soft text-success" : ""}>
              {previewKept ? <Check /> : <Heart />} {previewKept ? "Keep selected" : `Keep this ${noun}`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}