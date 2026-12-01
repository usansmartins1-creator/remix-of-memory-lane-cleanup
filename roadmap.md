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