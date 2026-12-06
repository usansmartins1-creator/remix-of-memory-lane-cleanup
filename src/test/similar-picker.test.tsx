import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SimilarPicker } from "@/components/similar-picker";
import type { PhotoAsset, SimilarGroup } from "@/lib/photos/types";

const groups: SimilarGroup[] = [2024, 2023].map((year) => ({
  id: `group-${year}`,
  assets: Array.from({ length: 5 }, (_, i) => ({
    id: `${year}-${i}`, uri: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    kind: "photo", takenAt: new Date(year, 11, 5, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
  })),
}));

afterEach(cleanup);

describe("similar photo decisions", () => {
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

  it("limits shared grid and preview selection to 3 while allowing unselection at the limit", () => {
    const done = vi.fn<(assets: PhotoAsset[]) => void>();
    render(<SimilarPicker groups={groups.slice(0, 1)} saving={false} onDone={done} />);
    for (let i = 1; i <= 3; i++) fireEvent.click(screen.getByRole("button", { name: `Keep photo ${i}` }));
    expect(screen.getByRole("button", { name: "Keep photo 4" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Preview photo 4" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Keep this photo" })).toBeDisabled();
    fireEvent.click(dialog.getByRole("button", { name: "Previous photo" }));
    expect(dialog.getByRole("button", { name: "Keep this photo" })).toBeEnabled();
    fireEvent.click(dialog.getByRole("button", { name: "Keep this photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Next photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Keep this photo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    expect(done.mock.calls[0]?.[0].map((asset) => asset.id)).toEqual(["2024-2", "2024-4"]);
  });
});