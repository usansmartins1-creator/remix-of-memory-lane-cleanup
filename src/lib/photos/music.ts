export const MUSIC_CLIP_COUNT = 50;

/** Public files are copied into the app bundle, including Capacitor's local origin. */
export const MUSIC_CLIPS = Array.from({ length: MUSIC_CLIP_COUNT }, (_, index) => ({
  title: `Memory loop ${index + 1}`,
  url: `/music/memory-${String(index + 1).padStart(2, "0")}.mp3`,
}));

export function dailyMusicIndex(date = new Date()): number {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  return ((Math.floor(day) % MUSIC_CLIP_COUNT) + MUSIC_CLIP_COUNT) % MUSIC_CLIP_COUNT;
}

export function musicSource(index = dailyMusicIndex()): string {
  const clip = MUSIC_CLIPS[((index % MUSIC_CLIP_COUNT) + MUSIC_CLIP_COUNT) % MUSIC_CLIP_COUNT];
  return clip?.url ?? "/music/memory-01.mp3";
}
