# iOS wrapper setup

Installing the website in a wrapper does not automatically grant access to Photos.
The web app now detects Capacitor and calls the included `RewindPhotos` PhotoKit
plugin. It intentionally never falls back to sample photos in native mode.

## Capacitor (7 or 8)

1. In your existing wrapper project, add `RewindPhotosPlugin.swift`,
   `SimilarPhotoGrouping.swift`, and `RewindBridgeViewController.swift` to the
   Xcode **App target**. Set the iOS deployment target to **iOS 13 or later**
   (or the newer minimum required by your installed Capacitor version).
2. In `Main.storyboard`, select the Capacitor bridge view controller. Set its
   custom class to `RewindBridgeViewController`, with module **App**. If you
   already use a custom bridge controller, instead add
   `bridge?.registerPluginInstance(RewindPhotosPlugin())` in its
   `capacitorDidLoad()` override; do not replace your existing controller.
3. Add this entry to the app's `Info.plist`:

   ```xml
   <key>NSPhotoLibraryUsageDescription</key>
   <string>Rewind uses your photos to show past memories and lets you choose screenshots and similar photos to remove.</string>
   ```

   No add-only permission is required: Rewind does not save photos.
4. Update the web code your wrapper uses. For a remotely hosted wrapper,
   publish the updated Lovable app and keep the existing server URL configuration.
   For bundled content, follow your wrapper's existing bundling process; this is
   a full-stack TanStack app, not a static `index.html` build.
5. Run `npx cap sync ios` in the wrapper project, then build and reinstall from
   Xcode. A website update alone cannot add a compiled native plugin.
6. Allow Photos access on first launch. Limited access is supported but only
   selected photos are visible. Change access under Settings → Apps → Rewind → Photos.

## Other wrapper services

Ask the wrapper service to add the included PhotoKit plugin and expose the
`RewindPhotos` Capacitor bridge, or use its own native photo integration with
`setPhotoProvider`. A plain WKWebView / home-screen website cannot enumerate
or delete the iPhone photo library. Do not claim native integration is active
until the plugin is compiled and tested on a device.

## Scope and device checks

- On This Day uses the device's local date and previous years.
- Screenshots use PhotoKit's screenshot subtype, not filename guesses.
- Similar groups use **Apple Vision visual feature prints** for all accessible
  non-screenshot photos matching the selected **month and day across all years up to
  the selected year**, including ordinary separate shots and bursts. For example,
  selecting December 5 scans Dec 5, 2026, Dec 5, 2025, Dec 5, 2024, etc. Each exact
  local date is isolated before comparisons: 2024 photos never match 2023 photos.
  The initial task uses today's month/day. Cleanup reviews dated groups from all
  matching years in one session, newest first, with one final success screen.
  Success offers five days before or ahead of the selected calendar-date anchor,
  requiring Continue after every completed month/day session (not after each year).
  Users may keep any number of photos per group; zero keeps marks the entire group
  for deletion. Each grid photo has an enlarge control; the full-screen preview
  supports previous/next navigation and the same keep choices as the grid.
  Matching runs on-device; no images or features are uploaded. PhotoKit may
  download iCloud thumbnails when needed. Limited access restricts the scan to
  the user's selected photos.
- Vision revision 1 is pinned with a trial distance cutoff of 15.0 (raised from
  10.0 to allow more variation in framing after missed-match reports). Known frames from the
  same PhotoKit burst also match even when their visual distance is higher.
  Groups contain at most **six photos**. The closest matching pair seeds each
  group; additional photos are ranked by average Vision distance to its members,
  and must match every member. Lower distance means greater similarity. Ties use
  stable input order. Remaining matching photos form additional groups; a lone
  seventh frame gets its closest eligible partner (five plus two instead of six
  plus an omitted photo). The per-day group limit still applies after grouping.
  Every pair in a group must match: matching A–B and B–C alone cannot put an
  unrelated A–C pair in one group. Singletons are excluded; the existing bridge
  limit returns at most 30 groups for each day's cleanup. This is similarity,
  not a guarantee of duplicates: the user still chooses what to keep and Apple
  confirms deletion. Validate/calibrate the cutoff on representative iPhone
  photos before releasing; it may miss more heavily edited or cropped shots.
- A missing thumbnail or failed visual comparison reports a retryable error
  rather than silently substituting sample photos or claiming no matches. When
  no groups are found, the cleanup screen reports accessible photo/comparison
  counts and the closest distance/cutoff from the native scan. Full Photos
  access is confirmed for the current investigation; Limited access still
  restricts candidates on other devices.
  The diagnostic counts cover all matching years; singleton days contribute photos
  but no comparisons. Years with fewer than two photos are not sent to Vision.
  Each year's features are released before processing the next year.
  The scan processes thumbnails sequentially off the main thread; a large
  day or iCloud downloads may take longer. Only the returned groups are resized
  for the keep grid.
- Images are resized for display; original photo-resource bytes are counted
  for metrics (0 if the resource cannot be read, never guessed). iCloud-only
  images require network access and can take longer to load.
- `getSimilarVideos` takes the same options as `getSimilarGroups` and groups similar video takes by comparing poster frames; rows carry `kind: "video"`, `durationSeconds`, and a poster-frame `uri`. Sizes come from metadata only.
- Expanded video previews offer **Play video**, with inline playback controls and the same keep/delete badge over the media. `getVideoSource({ id })` requests only the selected video from PhotoKit after Play is tapped; iCloud-only videos may download at that point. Ordinary videos play from their local URL; edited compositions are temporarily exported as MP4 for playback, with the previous export removed after a replacement succeeds. Nothing is uploaded. Rebuild the wrapper to add this bridge method; test local, iCloud-only, edited videos, playback sound, navigation, and closing the preview on iPhone. Browser samples play a public CC0 flower clip rather than real library videos.
- `deleteAssets` fetches burst frames too and returns `unavailable` for IDs that
  are already gone or that iOS will not delete; the app settles those instead
  of retrying, and offers "Skip these photos" if a deletion keeps failing.
- Apple asks for deletion confirmation. Cancelled/failed deletion does not
  increment cleanup metrics. Deleted assets enter Recently Deleted; reported
  bytes are removed asset sizes, not immediately reclaimed device storage.
- The viewport uses `viewport-fit=cover` and all screens add safe-area insets.
  If your wrapper ignores these insets, configure its WKWebView to respect
  the native safe-area layout guides rather than overlaying the status bar.
- Existing cleanup totals from the sample library are not reset automatically.

The browser tests validate the bridge contract, not compiled Swift. Verify
permission denial, limited/full access, iCloud images, visual grouping, deletion
cancellation and confirmation, and notch/home-indicator spacing on an iPhone.

## Updating an already installed wrapper

Replace the existing `RewindPhotosPlugin.swift` with this version and add
`SimilarPhotoGrouping.swift` to the App target. Sync, rebuild, and reinstall
from Xcode as above; publishing only the web app does not update Vision code.

Add `Tests/SimilarPhotoGroupingTests.swift` to an iOS unit-test target (not the
App target), together with `SimilarPhotoGrouping.swift`, and run Product → Test.
These tests exercise clustering; they do not validate Vision image distances.
On a real iPhone, take two nearly identical ordinary shots today plus an
unrelated shot, open cleanup, and verify the matching pair appears without the
unrelated photo. Also test a day with no pairs, more than three pairs, limited
Photos access, rotated/edited shots, and unavailable iCloud photos. Select keep
images, finish cleanup, cancel Apple's prompt first, then confirm a deletion
and verify the result/metrics. Device compilation and these checks must run in
the external wrapper; they cannot be verified in the browser preview.

For multi-year cleanup, update **both** `RewindPhotosPlugin.swift` and
`SimilarPhotoGrouping.swift`, rebuild, and reinstall. Confirm five near-identical
photos dated Dec 5, 2024 form their own group, five dated Dec 5, 2023 form another,
and Dec 4/6 photos are excluded. Verify the date on each group, that Next group
continues directly from 2024 to 2023, and that only Finish cleanup requests deletion
and shows success. Test zero-keeps deletion and keep selection in the enlarged
preview, including Apple's cancellation prompt. Publishing web changes alone
cannot replace the older native plugin's today-only fetch.

## Screenshot decisions, music, and daily reminders

Replace `RewindPhotosPlugin.swift` with the latest version, sync, rebuild, and
reinstall the wrapper. Keep the existing bridge registration and grouping file.
The new screenshot options (`excludeIds`, optional local `date`) must be compiled
into the installed plugin: older binaries ignore remembered exclusions.
The first batch is up to ten of today's screenshots; additional batches request
50 across all dates, excluding all kept IDs and the current session's reviewed IDs
before the limit. Keep choices persist as IDs on this device. Removing app data
also removes these choices. Deletion still requires Apple's confirmation.

Music starts when the user presses the sound control; Web Audio provides the
fade on iOS, where element volume is not reliably writable. The plugin configures
the audio session for playback so the silent switch does not silence the reel.
Fifty 16-second CC0 excerpts are bundled under `public/music` (3.08 MiB of MP3
data). A deterministic daily clip loads from the app's own `/music/` path on
both hosted and `capacitor://localhost` builds, so music needs no network and
must be copied with the wrapper's web assets. Local files do not bypass iOS
autoplay policy: audible playback still starts from the sound-button gesture.
Verify sound offline with the silent switch on/off, mute/unmute, pause/resume,
reel completion, and close.

## Remembered group decisions and cleanup choices

Cleanup opens on two independent choices: **Group photos** or **Screenshots**.
Neither starts scanning automatically. Group-photo decisions are saved when the
user presses Next group or Finish cleanup. Only asset IDs are stored locally;
no image data is persisted. Reviewed IDs are excluded before native grouping and
its per-day limit; custom providers also have a filtering fallback. New photos
can still form new groups. Deletion choices remain in a saved queue until Apple
confirms deletion, including if the user cancels or leaves the app. Reopening
Group photos can finish saved deletions without repeating keep choices. Removing
app data also removes these decisions.

## Unvisited-day reminders

The home screen offers an opt-in **6 PM local time** reminder, using Apple's
local notifications, not APNs/FCM. Example: “Today's memories are waiting.
Clean up to save ~5.0 MB (last scan estimate).” With no estimated savings, it
invites a look at memories and a quick cleanup without promising storage savings.

The plugin schedules up to **60 dated, non-repeating alerts from tomorrow**.
Any app visit cancels today's alert before requesting a new scan. The root
screen handles initial visits and returning to the app, including opening
Cleanup or Memories directly. Native load/foreground observers also cancel
today's alert, even if the web page is slow or offline. Remaining alerts are
rescheduled on visits; disabling removes the entire queue, including the old
repeating reminder. After 60 days without opening the app, reminders stop until
the next visit, respecting iOS's limit on pending local notifications.

The amount remains a conservative **last-scan estimate**, not a fresh scan
while the app is closed. It uses up to 100 unkept screenshots from the scan day
and up to 30 unreviewed groups per matching historical day, estimating deletion
after keeping the three largest images in each group. This is an estimate only,
not a keep limit. Photos stay on-device. Focus/notification settings can defer
alerts, and asset sizes are not necessarily immediately reclaimed device space.

**Rebuild and reinstall the iPhone wrapper with the updated plugin.** A web-only
publish cannot install native exclusion or notification lifecycle changes. Test
6 PM on an unvisited day; open any screen before 6 PM and verify no alert that
day; test disabled notifications, permission denial, offline/failed photo scans,
returning from background, timezone changes, and reopening after cancellation.
Browser tests validate decisions and bridge calls, not compiled Swift or actual
iPhone delivery.
