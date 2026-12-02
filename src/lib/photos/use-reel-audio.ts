import { useEffect, useRef, useState } from "react";
import music from "@/assets/memories_piano_loop.mp3.asset.json";

export function musicSource(location: { protocol: string; hostname: string }): string {
  // Bundled Capacitor pages have no Lovable asset server on their local origin.
  const bundled = location.protocol === "capacitor:" || location.protocol === "ionic:" || (location.hostname === "localhost" && location.protocol === "https:");
  return bundled ? new URL(music.url, "https://memory-lane-cleanup.lovable.app").href : music.url;
}

export function useReelAudio(playing: boolean) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fade = useRef<number | null>(null);
  const generation = useRef(0);
  const [soundOn, setSoundOn] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [source, setSource] = useState(music.url);
  const graph = useRef<{ context: AudioContext; gain: GainNode } | null>(null);

  const stop = () => {
    generation.current += 1;
    if (fade.current !== null) window.clearInterval(fade.current);
    fade.current = null;
    audioRef.current?.pause();
  };

  const start = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const ticket = ++generation.current;
    // Both resume() and play() must run inside the click, not a later effect.
    const graphValue = graph.current;
    if (graphValue) {
      void graphValue.context.resume().catch(() => {});
      graphValue.gain.gain.cancelScheduledValues(graphValue.context.currentTime);
      graphValue.gain.gain.setValueAtTime(0, graphValue.context.currentTime);
      graphValue.gain.gain.linearRampToValueAtTime(0.5, graphValue.context.currentTime + 0.8);
    } else audio.volume = 0;
    void audio.play().then(() => {
      if (ticket !== generation.current) return;
      setAudioError("");
      if (graphValue) return;
      // Fallback for browsers without Web Audio.
      if (fade.current !== null) window.clearInterval(fade.current);
      fade.current = window.setInterval(() => {
        audio.volume = Math.min(0.5, audio.volume + 0.05);
        if (audio.volume >= 0.5 && fade.current !== null) { window.clearInterval(fade.current); fade.current = null; }
      }, 80);
    }).catch((e: unknown) => {
      if (ticket !== generation.current) return;
      setSoundOn(false);
      setAudioError(e instanceof DOMException && e.name === "NotAllowedError" ? "Sound is paused by your browser. Press the sound button to resume." : "Music couldn't load. Check your connection and try the sound button again.");
    });
  };

  useEffect(() => {
    const audio = audioRef.current;
    setSource(musicSource(window.location));
    // React detaches DOM refs before passive cleanup, so retain the element.
    return () => { stop(); audio?.pause(); void graph.current?.context.close(); graph.current = null; };
  }, []);

  useEffect(() => {
    if (soundOn && playing) start(); else stop();
    // start/stop read the current refs; changes to playback state own this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundOn, playing]);

  const toggleSound = () => {
    if (soundOn) { stop(); setSoundOn(false); return; }
    const audio = audioRef.current;
    if (!audio) return;
    try {
      if (!graph.current) {
        const AudioContextClass = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioContextClass) {
          const context = new AudioContextClass();
          const gain = context.createGain();
          context.createMediaElementSource(audio).connect(gain);
          gain.connect(context.destination);
          graph.current = { context, gain };
          audio.volume = 1;
        }
      }
    } catch { /* HTML audio remains available if an audio graph is unsupported. */ }
    setAudioError("");
    setSoundOn(true);
    if (playing) start();
  };

  return { audioRef, soundOn, toggleSound, source, audioError, resumeSoundFromGesture: () => { if (soundOn) start(); }, onAudioError: () => { stop(); setSoundOn(false); setAudioError("Music couldn't load. Check your connection, then try sound again."); } };
}