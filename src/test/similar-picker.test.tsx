import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SimilarPicker } from "@/components/similar-picker";
import type { PhotoAsset, SimilarGroup } from "@/lib/photos/types";
import { setPhotoProvider } from "@/lib/photos/service";
import { MockPhotoProvider } from "@/lib/photos/mock-provider";

const groups: SimilarGroup[] = [2024, 2023].map((year) => ({
  id: `group-${year}`,
  assets: Array.from({ length: 5 }, (_, i) => ({
    id: `${year}-${i}`, uri: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    kind: "photo", takenAt: new Date(year, 11, 5, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
  })),
}));

afterEach(cleanup);

describe("similar photo decisions", () => {
  it("requests video only after Play and stops displaying it when navigating", async () => {
    const provider = new MockPhotoProvider();
    const source = vi.spyOn(provider, "getVideoSource").mockResolvedValue("https://example.com/clip.mp4");
    setPhotoProvider(provider);
    const videos = groups.slice(0, 1).map((group) => ({ ...group, assets: group.assets.map((asset) => ({ ...asset, kind: "video" as const })) }));
    render(<SimilarPicker groups={videos} saving={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview video 1" }));
    expect(source).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    await waitFor(() => expect(screen.getByLabelText("Video 1 playback")).toHaveAttribute("src", "https://example.com/clip.mp4"));
    expect(source).toHaveBeenCalledWith("2024-0");
    fireEvent.click(screen.getByRole("button", { name: "Keep this video" }));
    expect(screen.getByRole("button", { name: "Keep this video" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Next video" }));
    expect(screen.queryByLabelText("Video 1 playback")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play video" })).toBeEnabled();
    expect(source).toHaveBeenCalledTimes(1);
  });

  it("does not attach a late video response to another preview", async () => {
    const provider = new MockPhotoProvider();
    let resolve!: (url: string) => void;
    vi.spyOn(provider, "getVideoSource").mockReturnValue(new Promise<string>((done) => { resolve = done; }));
    setPhotoProvider(provider);
    const videos = groups.slice(0, 1).map((group) => ({ ...group, assets: group.assets.map((asset) => ({ ...asset, kind: "video" as const })) }));
    render(<SimilarPicker groups={videos} saving={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview video 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    fireEvent.click(screen.getByRole("button", { name: "Next video" }));
    await act(async () => { resolve("https://example.com/old.mp4"); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Play video" })).toBeEnabled());
    expect(screen.queryByLabelText("Video 2 playback")).not.toBeInTheDocument();
  });

  it("allows retrying a video that fails to open without changing keep decisions", async () => {
    const provider = new MockPhotoProvider();
    const source = vi.spyOn(provider, "getVideoSource").mockRejectedValueOnce(new Error("offline")).mockResolvedValue("https://example.com/retry.mp4");
    setPhotoProvider(provider);
    const videos = groups.slice(0, 1).map((group) => ({ ...group, assets: group.assets.map((asset) => ({ ...asset, kind: "video" as const })) }));
    render(<SimilarPicker groups={videos} saving={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview video 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Keep this video" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    await waitFor(() => expect(screen.getByLabelText("Video 1 playback")).toHaveAttribute("src", "https://example.com/retry.mp4"));
    expect(source).toHaveBeenCalledTimes(2);
  });
  it("permits zero keeps for every group and sends every photo for deletion", () => {
    const done = vi.fn<(assets: PhotoAsset[]) => void>();
    render(<SimilarPicker groups={groups} saving={false} onDone={done} />);
    fireEvent.click(screen.getByRole("button", { name: "Next group" }));
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    expect(done).toHaveBeenCalledWith(groups.flatMap((group) => group.assets));
  });

  it("shares keep decisions between the grid and large preview, including unselecting", () => {
    const done = vi.fn<(assets: PhotoAsset[]) => void>();
    render(<SimilarPicker groups={groups.slice(0, 1)} saving={false} onDone={done} />);
    fireEvent.click(screen.getByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview photo 1" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Keep this photo" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(dialog.getByRole("button", { name: "Keep this photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Next photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Keep this photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Keep photo 1" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Keep photo 2" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    expect(done.mock.calls[0]?.[0].map((asset) => asset.id)).toEqual(["2024-0", "2024-2", "2024-3", "2024-4"]);
  });

  it("allows selecting more than 3 photos and even keeping every photo in a group", () => {
    const done = vi.fn<(assets: PhotoAsset[]) => void>();
    render(<SimilarPicker groups={groups.slice(0, 1)} saving={false} onDone={done} />);
    for (let i = 1; i <= 4; i++) fireEvent.click(screen.getByRole("button", { name: `Keep photo ${i}` }));
    expect(screen.getByRole("button", { name: "Keep photo 5" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Preview photo 5" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Keep this photo" })).toBeEnabled();
    fireEvent.click(dialog.getByRole("button", { name: "Keep this photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    expect(done.mock.calls[0]?.[0]).toEqual([]);
  });

  it("marks unselected photos for deletion on load and switches badge when kept", () => {
    render(<SimilarPicker groups={groups.slice(0, 1)} saving={false} onDone={vi.fn()} />);
    const first = screen.getByRole("button", { name: "Keep photo 1" });
    expect(within(first).getByText("Delete")).toBeInTheDocument();
    fireEvent.click(first);
    expect(within(first).getByText("Keep")).toBeInTheDocument();
    expect(within(first).queryByText("Delete")).not.toBeInTheDocument();
  });

  it("navigates between photos by swiping left and right in expanded preview", () => {
    render(<SimilarPicker groups={groups.slice(0, 1)} saving={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview photo 1" }));
    const dialog = within(screen.getByRole("dialog"));
    const swipeArea = dialog.getByTestId("preview-swipe-area");
    const swipe = (fromX: number, toX: number) => {
      fireEvent(swipeArea, new MouseEvent("pointerdown", { bubbles: true, clientX: fromX }));
      fireEvent(swipeArea, new MouseEvent("pointermove", { bubbles: true, clientX: toX }));
      fireEvent(swipeArea, new MouseEvent("pointerup", { bubbles: true, clientX: toX }));
    };
    expect(dialog.getByText(/Photo 1 of 5/)).toBeInTheDocument();
    swipe(250, 140);
    expect(dialog.getByText(/Photo 2 of 5/)).toBeInTheDocument();
    swipe(100, 220);
    expect(dialog.getByText(/Photo 1 of 5/)).toBeInTheDocument();
  });

  it("keeps the current photo on short, cancelled, and outward edge swipes", () => {
    render(<SimilarPicker groups={groups.slice(0, 1)} saving={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview photo 1" }));
    const dialog = within(screen.getByRole("dialog"));
    const area = dialog.getByTestId("preview-swipe-area");
    const pointer = (type: string, x: number) => fireEvent(area, new MouseEvent(type, { bubbles: true, clientX: x }));
    pointer("pointerdown", 250);
    pointer("pointermove", 220);
    pointer("pointerup", 220);
    expect(dialog.getByRole("img", { name: "Photo 1" })).toBeInTheDocument();
    pointer("pointerdown", 250);
    pointer("pointermove", 100);
    pointer("pointercancel", 100);
    pointer("pointerup", 100);
    expect(dialog.getByRole("img", { name: "Photo 1" })).toBeInTheDocument();
    pointer("pointerdown", 100);
    pointer("pointerup", 250);
    expect(dialog.getByRole("button", { name: "Previous photo" })).toBeDisabled();
    expect(dialog.getByRole("img", { name: "Photo 1" })).toBeInTheDocument();
  });
});