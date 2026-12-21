<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Photo access goes through `PhotoLibraryProvider`; call `getPhotoProvider` only from effects/handlers so Capacitor detection selects `NativePhotoProvider` via `setPhotoProvider` without SSR side effects. Browser previews use mocks; native failures never fall back to samples.
- The native iOS shell compiles and registers the PhotoKit `RewindPhotos` plugin from `native/ios`; its bridge contract lives in `native-provider.ts` so all screens use the same permission and deletion semantics.
- Native similar-photo scans match the selected local month/day across years up to the selected year, partition into exact-date buckets before Vision revision-1 complete-link comparisons, and apply the group limit per bucket; this prevents cross-year matches and later years being hidden by today's limit.
- Return native scan diagnostics through the provider's optional scan method; retain the groups-only fallback for custom providers so empty results can be investigated without breaking existing integrations.
- Use shared safe-area classes and `viewport-fit=cover` for page spacing and reel controls so native status bars and home indicators do not cover content.
- Cleanup metrics (streak, freed bytes, count) live in `src/lib/photos/metrics.ts` as pure functions persisted to localStorage — testable and works offline.
- Use separate semantic photo-overlay foreground and selection-success tokens in the global stylesheet — photo captions stay legible independently of the page theme.
- Keep screenshot decisions as device-local IDs in `cleanup-state.ts` and exclude them inside providers before applying batch limits, so kept photos never reappear just because a batch is full.
- Day continuations use an explicit queue and a success-screen checkpoint after each day; never start the next scan automatically.
- Flatten date-isolated `similarDays` groups into one cleanup session across years, with a single completion checkpoint per selected month/day and a separate calendar anchor for five-day continuations; this avoids year-by-year interruptions without mixing photos across dates.
- Keep grid and enlarged-preview selections in `SimilarPicker`'s shared state, allowing any number of keeps per group (zero to all); this makes both views produce identical deletion decisions.
- Schedule opt-in iOS reminders (6 PM local) as one-shot notifications from tomorrow, rescheduled by any app visit in `__root.tsx` so visited days get none, through the existing native bridge, using clearly labeled last-scan estimates; iOS background execution cannot guarantee a fresh daily scan and private photos must not be uploaded for reminders.
- Keep reel audio lifecycle in `use-reel-audio.ts`: unlock sound in the user's click, fade through Web Audio, and stop on pause, completion, or unmount; serve the bundled clips from local `public/music` paths on every origin so native playback never depends on a remote asset host.
- Global pastel glow look lives in `glow-card`/`glass` utilities in styles.css; reuse them instead of per-screen gradients.
- Store reviewed group-photo IDs and unconfirmed deletion IDs in `cleanup-state.ts`, filtering in providers and `scanSimilarPhotos`; reviewed photos never reappear and cancelled deletions can be finished later. `deleteAssets` reports `unavailable` IDs (already gone or undeletable, burst frames included in the fetch) which are settled like deletions, with a "Skip these photos" escape; a deletion that can never succeed must not block cleanup.
- `/cleanup` opens on a choice between group photos, videos and screenshots; never auto-start any flow.
- Video cleanup reuses the similar-group pipeline (`getSimilarVideos`, optional on providers) with poster-frame feature prints and the shared reviewed/pending state; whole videos are never decoded or downloaded to scan or size them.
- Resolve playable video through the provider only on explicit Play; PhotoKit supplies local URLs or an on-demand temporary export for edited compositions, keeping scans lightweight and private.
- Cap native similar groups at six using cached Vision distances: closest-pair seeds, average-distance additions with complete-link eligibility, and closest-partner singleton recovery; this prioritizes visual similarity without dropping a seventh match. Sample bursts use stable equal-score partitioning with the same cap.
