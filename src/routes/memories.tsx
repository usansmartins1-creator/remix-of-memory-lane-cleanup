import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import music from "@/assets/memories_piano_loop.mp3.asset.json";
import { X, MapPin, Camera, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { getPhotoProvider, type PhotoAsset } from "@/lib/photos/service";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/memories")({
  head: () => ({ meta: [
    { title: "On This Day — Rewind" },
    { name: "description", content: "A story reel of photos taken on this date in past years." },
    { property: "og:title", content: "On This Day — Rewind" },
    { property: "og:description", content: "A story reel of photos taken on this date in past years." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Memories,
});

const DURATION = 5000;

function Memories() {
  const [items, setItems] = useState<PhotoAsset[]>([]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getPhotoProvider().getOnThisDay(new Date())
      .then((assets) => { if (active) setItems(assets); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Your memories couldn't be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    if (paused || !items.length || i >= items.length) return;
    const t = setTimeout(() => setI((x) => x + 1), DURATION);
    return () => clearTimeout(t);
  }, [i, paused, items.length]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeRef = useRef<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const fadeTo = (target: number, after?: () => void) => {
    const a = audioRef.current; if (!a) return;
    if (fadeRef.current) clearInterval(fadeRef.current);
    fadeRef.current = window.setInterval(() => {
      const next = a.volume + (target > a.volume ? 0.04 : -0.06);
      if ((target > a.volume && next >= target) || (target <= a.volume && next <= target)) {
        a.volume = Math.max(0, Math.min(1, target)); if (fadeRef.current) clearInterval(fadeRef.current); fadeRef.current = null; after?.();
      } else a.volume = Math.max(0, Math.min(1, next));
    }, 60);
  };
  const shouldPlay = soundOn && !paused && items.length > 0 && i < items.length;
  useEffect(() => {
    const a = audioRef.current; if (!a) return;
    if (shouldPlay) {
      if (a.paused) a.volume = 0;
      a.play().then(() => fadeTo(0.5)).catch(() => setSoundOn(false));
    } else fadeTo(0, () => a.pause());
  }, [shouldPlay]);
  useEffect(() => () => { if (fadeRef.current) clearInterval(fadeRef.current); audioRef.current?.pause(); }, []);
  const toggleSound = () => {
    const a = audioRef.current;
    if (!soundOn && a) { a.volume = 0; a.play().then(() => setSoundOn(true)).catch(() => {}); }
    else setSoundOn(false);
  };

  const done = items.length > 0 && i >= items.length;
  const cur = items[Math.min(i, items.length - 1)];
  const yearsAgo = cur ? new Date().getFullYear() - new Date(cur.takenAt).getFullYear() : 0;

  return (
    <main className="fixed inset-0 overflow-hidden bg-background">
      {items.map((a, k) => (
        <div key={a.id} className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: k === Math.min(i, items.length - 1) && !done ? 1 : 0 }}>
          {k === i && <img src={a.uri} alt={a.caption ?? ""} className={`${k % 2 ? "kb-b" : "kb-a"} h-full w-full object-cover`} />}
        </div>
      ))}
      {!done && <div className="absolute inset-0 bg-gradient-to-b from-scrim via-transparent to-scrim" />}

      <div className="reel-progress absolute inset-x-0 top-0 z-10 flex gap-1 px-3">
        {items.map((a, k) => (
          <div key={a.id} className="h-1 flex-1 overflow-hidden rounded-full bg-photo-foreground/25">
            <div className="h-full bg-photo-foreground" style={k < i ? { width: "100%" } : k === i ? { animation: `progress ${DURATION}ms linear forwards`, animationPlayState: paused ? "paused" : "running" } : { width: 0 }} />
          </div>
        ))}
      </div>
      <audio ref={audioRef} src={music.url} loop preload="auto" />
      <div className="reel-controls absolute right-3 z-20 flex gap-2">
        <Button variant="secondary" size="icon" aria-label={soundOn ? "Mute music" : "Play music"} onClick={toggleSound} className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card">{soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</Button>
        <Button variant="secondary" size="icon" aria-label={paused ? "Play" : "Pause"} onClick={() => setPaused((p) => !p)} className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card">{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</Button>
        <Link to="/" aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card"><X className="h-5 w-5" /></Link>
      </div>

      {!done && items.length > 0 && (
        <>
          <Button variant="ghost" aria-label="Previous" className="absolute inset-y-0 left-0 z-10 h-full w-1/3 rounded-none p-0 hover:bg-transparent" onClick={() => setI((x) => Math.max(0, x - 1))} />
          <Button variant="ghost" aria-label="Next" className="absolute inset-y-0 right-0 z-10 h-full w-1/3 rounded-none p-0 hover:bg-transparent" onClick={() => setI((x) => x + 1)} />
        </>
      )}

      {cur && !done && (
        <div key={cur.id} className="reel-caption absolute inset-x-0 bottom-0 z-0 p-6 text-photo-foreground animate-in fade-in slide-in-from-bottom-4 duration-700">
          <span className="rounded-full bg-primary px-3 py-1 text-sm font-bold text-primary-foreground">{new Date(cur.takenAt).getFullYear()}</span>
          <span className="ml-2 text-sm text-photo-foreground/80">{yearsAgo} {yearsAgo === 1 ? "year" : "years"} ago · {new Date(cur.takenAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <h1 className="mt-3 font-display text-4xl font-bold">{cur.caption}</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-photo-foreground/75">
            {cur.exif?.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{cur.exif.location}</span>}
            {cur.exif && <span className="flex items-center gap-1"><Camera className="h-3 w-3" />{cur.exif.camera} · {cur.exif.aperture} · {cur.exif.shutter} · ISO {cur.exif.iso}</span>}
          </div>
        </div>
      )}

      {!items.length && <div className="safe-page absolute inset-0 grid place-items-center px-8 text-center"><div><h1 className="font-display text-3xl font-bold">{loading ? "Loading your memories…" : error ? "Connect your photos" : "No memories on this day"}</h1><p className="mt-3 text-sm text-muted-foreground">{error || (loading ? "" : "No accessible photos from this date in past years.")}</p>{error && <Button className="mt-5" onClick={() => setAttempt((a) => a + 1)}>Try again</Button>}</div></div>}
      {done && (
        <div className="absolute inset-0 z-10 grid place-items-center p-8 text-center animate-in fade-in">
          <div>
            <h2 className="font-display text-4xl font-bold">That's today's rewind</h2>
            <p className="mt-2 text-muted-foreground">Now give your camera roll a quick tidy.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="outline" onClick={() => setI(0)} className="h-auto rounded-full border border-border px-5 py-3 font-semibold">Replay</Button>
              <Link to="/cleanup" className="rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground">Start cleanup</Link>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
