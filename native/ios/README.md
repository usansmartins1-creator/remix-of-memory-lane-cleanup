# iOS wrapper setup

Installing the website in a wrapper does not automatically grant access to Photos.
The web app now detects Capacitor and calls the included `RewindPhotos` PhotoKit
plugin. It intentionally never falls back to sample photos in native mode.

## Capacitor (7 or 8)

1. In your existing wrapper project, add `RewindPhotosPlugin.swift` and
   `RewindBridgeViewController.swift` to the Xcode **App target**.
2. In `Main.storyboard`, select the Capacitor bridge view controller. Set its
   custom class to `RewindBridgeViewController`, with module **App**. If you
   already use a custom bridge controller, instead add
   `bridge?.registerPluginInstance(RewindPhotosPlugin())` in its
   `capacitorDidLoad()` override; do not replace your existing controller.
3. Add this entry to the app's `Info.plist`:

   ```xml
   <key>NSPhotoLibraryUsageDescription</key>
   <string>Rewind uses your photos to show past memories and lets you choose screenshots and burst photos to remove.</string>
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
- Similar groups currently use **actual iOS burst identifiers from today**,
  not visual duplicate detection. No artificial similar groups are generated.
- Images are resized for display; original photo-resource bytes are counted
  for metrics (0 if the resource cannot be read, never guessed). iCloud-only
  images require network access and can take longer to load.
- Apple asks for deletion confirmation. Cancelled/failed deletion does not
  increment cleanup metrics. Deleted assets enter Recently Deleted; reported
  bytes are removed asset sizes, not immediately reclaimed device storage.
- The viewport uses `viewport-fit=cover` and all screens add safe-area insets.
  If your wrapper ignores these insets, configure its WKWebView to respect
  the native safe-area layout guides rather than overlaying the status bar.
- Existing cleanup totals from the sample library are not reset automatically.

The browser tests validate the bridge contract, not compiled Swift. Verify
permission denial, limited/full access, iCloud images, burst grouping, deletion
cancellation and confirmation, and notch/home-indicator spacing on an iPhone.