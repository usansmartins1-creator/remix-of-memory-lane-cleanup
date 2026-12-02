import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReelAudio } from "@/lib/photos/use-reel-audio";

function AudioHarness({ playing }: { playing: boolean }) {
  const { audioRef, soundOn, toggleSound, source } = useReelAudio(playing);
  return <><audio ref={audioRef} src={source} /><button onClick={toggleSound}>{soundOn ? "Mute" : "Sound"}</button></>;
}

describe("reel audio lifecycle", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("starts inside the sound click rather than relying on autoplay", async () => {
    render(<AudioHarness playing />);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sound" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await act(async () => {});
  });

  it("pauses with the reel, resumes playback, and stops when closed", async () => {
    const view = render(<AudioHarness playing />);
    fireEvent.click(screen.getByRole("button", { name: "Sound" }));
    await act(async () => {});
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    view.rerender(<AudioHarness playing={false} />);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    view.rerender(<AudioHarness playing />);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await act(async () => {});
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    view.unmount();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("allows retry after a blocked playback attempt", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new DOMException("Blocked", "NotAllowedError"));
    render(<AudioHarness playing />);
    fireEvent.click(screen.getByRole("button", { name: "Sound" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sound" })).toBeInTheDocument());
    vi.mocked(HTMLMediaElement.prototype.play).mockResolvedValue();
    fireEvent.click(screen.getByRole("button", { name: "Sound" }));
    await screen.findByRole("button", { name: "Mute" });
    await act(async () => {});
  });
});