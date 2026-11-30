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