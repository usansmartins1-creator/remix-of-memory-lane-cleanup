# Memory Lane Cleanup

I want to build a photo memories and cleaning app with local integration, ready for mobile/Capacitor packaging.

The concept:
1. Daily Memory Summary: Users are shown an interactive video summary/story reel of photos that match the current date across previous years ("On This Day" flashbacks with Ken Burns animations, smooth transitions, and year/date badges).
2. Daily Cleanup Task (Hybrid style):
- Screenshots cleanup: Tinder-style card stack where the user swipes right to keep and swipes left to delete.
- Similar Photos cleanup: Similar/burst photos from that same day are grouped together and shown in a grid, and the user selects a maximum of 3 photos to keep (the rest are marked for deletion).
3. Feedback & metrics: Storage freed calculation, cleaned items counter, and daily cleaning streak.
4. Storage architecture: Built-in local test data with realistic dates, EXIF mock info, sample photos, and screenshots so everything is fully testable in the browser preview, with a clean service abstraction ready to plug into Capacitor native photo library plugins.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/df6d1d97-2ba6-4211-b1fe-19e7ae640abb).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
