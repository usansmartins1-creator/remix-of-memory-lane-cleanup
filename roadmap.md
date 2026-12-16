# Current work
- [x] Cap similar-photo groups at six using closest visual matches, and align sample groups.
- [x] Add grouping regressions: 63 app tests pass, plus 12 compiled Swift clustering cases (calendar tests excluded from the Linux harness).
- [x] Remember reviewed group-photo IDs and keep a recoverable queue for unconfirmed deletions.
- [x] Exclude reviewed photos across native, mock, home-count, reminder, and custom-provider scan paths.
- [x] Open Cleanup on independent Group photos and Screenshots choices.
- [x] Shorten 6 PM reminders and cancel today's alert on any app visit, before photo scans.
- [x] Run cleanup/reminder regressions and verify phone and desktop preview flows.
- [ ] Compile the updated native plugin and run iOS grouping tests in the external Xcode wrapper. Blocked: no Xcode or iOS wrapper here; Swift clustering was checked separately on Linux.
- [ ] Rebuild/reinstall on iPhone and verify real-photo grouping, saved decisions, deletion cancellation, safe areas, offline music, and visited-day reminder suppression. Blocked: external wrapper and device unavailable.
