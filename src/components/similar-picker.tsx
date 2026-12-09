import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Heart, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { canSelectMore, formatBytes, MAX_KEEP_PER_GROUP } from "@/lib/photos/metrics";
import type { PhotoAsset, SimilarGroup } from "@/lib/photos/types";

export function SimilarPicker({ groups, onDone, saving }: { groups: SimilarGroup[]; onDone: (del: PhotoAsset[]) => void; saving: boolean }) {
  const [g, setG] = useState(0);
  const [keep, setKeep] = useState<Record<string, Set<string>>>({});
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const group = groups[g];
  if (!group) return null;
  const sel = keep[group.id] ?? new Set<string>();
  const toggle = (id: string) => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else if (canSelectMore(next.size)) next.add(id);
    else return;
    setKeep({ ...keep, [group.id]: next });
  };
  const next = () => {
    if (g < groups.length - 1) { setPreviewIndex(null); setG(g + 1); return; }
    onDone(groups.flatMap((gr) => gr.assets.filter((a) => !keep[gr.id]?.has(a.id))));
  };
  const preview = previewIndex === null ? undefined : group.assets[previewIndex];
  const previewKept = preview ? sel.has(preview.id) : false;
  const loc = group.assets[0]?.exif?.location;
  const date = group.assets[0] && new Date(group.assets[0].takenAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="flex flex-1 flex-col">
      <p className="mb-3 font-display text-lg font-bold">Pick up to {MAX_KEEP_PER_GROUP} images to keep <span className="text-primary">({sel.size}/{MAX_KEEP_PER_GROUP})</span></p>
      <div className="grid grid-cols-3 gap-2">
        {group.assets.map((a, index) => {
          const on = sel.has(a.id);
          return (
            <div key={a.id} className={`relative aspect-square overflow-hidden rounded-lg ring-2 ${on ? "ring-success" : "ring-transparent"}`}>
              <Button variant="ghost" onClick={() => toggle(a.id)} disabled={saving || (!on && !canSelectMore(sel.size))} aria-label={`Keep photo ${index + 1}`} aria-pressed={on} className="h-full w-full rounded-none p-0 disabled:opacity-60">
                <img src={a.uri} alt="" className="h-full w-full object-cover" />
                {on && <span className="absolute left-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-success-soft text-success"><Check className="h-4 w-4 stroke-[3]" /></span>}
              </Button>
              <Button variant="secondary" size="icon" onClick={() => setPreviewIndex(index)} aria-label={`Preview photo ${index + 1}`} title="Enlarge photo" className="absolute bottom-1 right-1 h-8 w-8 rounded-full bg-background/90 text-foreground"><Maximize2 className="h-4 w-4" /></Button>
            </div>
          );
        })}
      </div>
      <p className="my-4 text-sm text-muted-foreground">{group.assets.length - sel.size} will be deleted · {formatBytes(group.assets.filter((a) => !sel.has(a.id)).reduce((s, a) => s + a.sizeBytes, 0))}</p>
      <div className="glass mt-auto rounded-3xl border border-border p-4">
        <div className="mb-2 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-3">
          <p className="text-sm font-semibold text-primary">Group {g + 1} of {groups.length}</p>
          <p className="truncate text-right text-xs text-muted-foreground">{group.assets.length} shots{loc ? ` · ${loc}` : ""}</p>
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
      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreviewIndex(null); }}>
        <DialogContent className="safe-page inset-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-3 rounded-none border-0 px-4 shadow-none sm:rounded-none [&>button]:right-5 [&>button]:top-[calc(var(--app-safe-top)+1.5rem)]" onKeyDown={(e) => {
          if (previewIndex === null) return;
          if (e.key === "ArrowLeft") { e.preventDefault(); setPreviewIndex(Math.max(0, previewIndex - 1)); }
          if (e.key === "ArrowRight") { e.preventDefault(); setPreviewIndex(Math.min(group.assets.length - 1, previewIndex + 1)); }
        }}>
          <div className="shrink-0 pr-10">
            <DialogTitle className="font-display">{date}</DialogTitle>
            <DialogDescription className="mt-2">Photo {(previewIndex ?? 0) + 1} of {group.assets.length} · {sel.size}/{MAX_KEEP_PER_GROUP} kept</DialogDescription>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            {preview && <img src={preview.uri} alt={`Photo ${(previewIndex ?? 0) + 1}`} className="h-full w-full object-contain" />}
            <Button variant="secondary" size="icon" aria-label="Previous photo" title="Previous photo" disabled={previewIndex === 0} onClick={() => setPreviewIndex((i) => Math.max(0, (i ?? 0) - 1))} className="absolute left-0 h-10 w-10 rounded-full bg-background/90"><ChevronLeft /></Button>
            <Button variant="secondary" size="icon" aria-label="Next photo" title="Next photo" disabled={previewIndex === group.assets.length - 1} onClick={() => setPreviewIndex((i) => Math.min(group.assets.length - 1, (i ?? 0) + 1))} className="absolute right-0 h-10 w-10 rounded-full bg-background/90"><ChevronRight /></Button>
          </div>
          <div className="mx-auto flex w-full max-w-md shrink-0 flex-col gap-2">
            <p className="text-center text-sm text-muted-foreground">{previewKept ? "Marked to keep" : "Marked for deletion"}</p>
            <Button variant={previewKept ? "secondary" : "default"} aria-label="Keep this photo" aria-pressed={previewKept} disabled={saving || (!previewKept && !canSelectMore(sel.size))} onClick={() => { if (preview) toggle(preview.id); }} className={previewKept ? "bg-success-soft text-success" : ""}>
              {previewKept ? <Check /> : <Heart />} {previewKept ? "Keep selected" : "Keep this photo"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}