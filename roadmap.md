# Theme refresh
- [x] Apply light sage and mint across all screens.
- [x] Update the keep grid title, instruction, and green checkmarks.
- [x] Verify the screens and cleanup flow.

# iOS photo access and safe areas
- [x] Add a native photo-library provider without sample-data fallback on iOS.
- [x] Add permission, unavailable-library, and empty-library states.
- [x] Add safe-area spacing to all screens; verify with simulated iPhone insets.
- [x] Test provider selection and the bridge contract; document Capacitor/Xcode rebuild requirements.
- [ ] Compile/register the included plugin in the user's external Xcode wrapper, reinstall, and verify real Photos access and safe areas on an iPhone. Blocked: external wrapper project and iPhone are not available here.

# Visual similar-photo detection
- [x] Add on-device visual matching and conservative grouping for today's ordinary photos.
- [x] Add grouping tests, pass browser bridge/cleanup tests, and update empty state and iOS installation instructions.
- [ ] Verify matching with real photos on iPhone. Blocked: Xcode wrapper and iPhone are not available here.
- [ ] Compile Swift and run the included iOS grouping tests. Blocked: no Swift/Xcode toolchain in this sandbox; run the documented unit-test target in the wrapper.
# Extended cleanup, music, and reminders
- [x] Remember kept screenshots and exclude them before batch limits.
- [x] Offer 50 additional screenshots after a completed batch.
- [x] Offer five calendar days forward/backward, pausing at each day's result.
- [x] Repair music loading and user-gesture playback; verify audio.
- [x] Add opt-in daily iPhone reminders with honestly dated storage estimates at 9 AM local time.
- [x] Test cleanup rules and verify browser flows.
- [ ] Verify native changes on iPhone. Blocked: external Xcode wrapper and device unavailable.

# Native grouping investigation and bundled music
- [x] Trace the native scan/grouping path and adjust overly restrictive matching without chaining unrelated photos.
- [x] Add actionable native scan diagnostics and update device-verification guidance.
- [x] Bundle 50 lightweight, CC0 local music clips within 5 MB total.
- [x] Select and play bundled clips without a network dependency; preserve gesture, pause, mute, and close behavior.
- [x] Run focused tests and verify the browser memory/cleanup flows.
- [ ] Compile the updated plugin and verify real-photo grouping and offline music on iPhone. Blocked: external Xcode wrapper and device unavailable.

# Multi-year On This Day cleanup
- [x] Scan matching month/day across years, clustering only within each exact local date.
- [x] Show dated groups and pause at each year's completed day; preserve five-day continuations.
- [x] Test date isolation, provider bridge, and cleanup checkpoints; verify browser flow (41 tests passed).
- [ ] Compile and verify multi-year matching on iPhone. Blocked: external Xcode wrapper and device unavailable.

# Combined cleanup and large photo previews
- [x] Combine all matching years into one session while keeping groups date-isolated.
- [x] Allow continuing with zero keeps to delete a whole group.
- [x] Add large photo previews with synchronized keep selection and navigation.
- [x] Run cleanup regressions (34 passed) and verify preview, deletion, and saved totals at mobile, current-preview, and desktop sizes.
- [x] Recommend a next step after remixing: test preview cleanup, then update the iPhone app and verify real-photo cleanup.

# Cleanup button wording
- [x] Rename "Swipe 50 more screenshots" to "Clean more screenshots".
- [x] Rename "Continue to similar photos" to "Continue with photo library".
- [x] Verify both labels in the browser and keep tests passing.

# Cleanup screen polish
- [x] Remove the dated line above the "Memories to keep" group list.
- [x] Restyle the "Group 1 of 5" line as a progress bar and verify on the cleanup screen.
- [x] Move "Pick up to 3 images to keep" to a larger subheading under "Memories to keep" and verify.

# Remembered reviews and cleanup entry
- [ ] Persist reviewed group IDs and pending deletion choices, excluding reviewed photos on all scan paths.
- [ ] Make Cleanup a choice screen with separate group-photo and screenshot sessions.
- [ ] Shorten 6 PM reminders and suppress delivery on any day the app is visited.
- [ ] Test decisions, cancellation recovery, entry choices, and reminder scheduling; verify browser flows.
- [ ] Verify compiled notification lifecycle on iPhone. Blocked: external Xcode wrapper and device unavailable.
