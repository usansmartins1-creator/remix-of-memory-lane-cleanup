import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cleanup } from "@/routes/cleanup";
import { setPhotoProvider } from "@/lib/photos/service";
import { MockPhotoProvider } from "@/lib/photos/mock-provider";
import { dayKey } from "@/lib/photos/metrics";
import { pendingGroupDeletionIds } from "@/lib/photos/cleanup-state";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock("@/lib/photos/reminders", () => ({ refreshDailyReminder: vi.fn().mockResolvedValue(undefined) }));

describe("cleanup continuation", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("opens on a choice screen without scanning either library", () => {
    const p = new MockPhotoProvider();
    const shots = vi.spyOn(p, "getScreenshots");
    const scans = vi.spyOn(p, "getSimilarGroups");
    setPhotoProvider(p);
    render(<Cleanup />);
    expect(screen.getByRole("heading", { name: "Cleanup tasks" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Group photos Keep/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Screenshots Swipe/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Videos Keep the best take/ })).toBeInTheDocument();
    expect(shots).not.toHaveBeenCalled();
    expect(scans).not.toHaveBeenCalled();
  });

  it("skips deletion on a truly empty group day and offers only the next day and home", async () => {
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getSimilarGroups").mockResolvedValue([]);
    const remove = vi.spyOn(p, "deleteAssets").mockRejectedValue(new Error("Must not delete an empty batch"));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    await screen.findByRole("heading", { name: "No similar photos on this day" });
    expect(screen.queryByRole("button", { name: "Remove saved photos" })).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Clean next day's photos" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choose another task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clean 5 days before" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clean 5 days ahead" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back home" })).toHaveAttribute("href", "/");
  });

  it("keeps saved deletions visible when an empty scan's deletion is cancelled", async () => {
    const ids = ["saved-1", "saved-2"];
    localStorage.setItem("rewind.reviewed-groups.v1", JSON.stringify({ reviewed: ids, pending: ids }));
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getSimilarGroups").mockResolvedValue([]);
    const remove = vi.spyOn(p, "deleteAssets").mockRejectedValue(new Error("Deletion cancelled"));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    await screen.findByRole("heading", { name: "Saved photos to remove" });
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove saved photos" }));
    await screen.findByText("Deletion cancelled");
    expect(pendingGroupDeletionIds()).toEqual(ids);
    expect(screen.getByRole("button", { name: "Retry cleanup" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip these photos" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(pendingGroupDeletionIds()).toEqual([]);
  });

  it("only scans the cleanup type the user chooses", async () => {
    const p = new MockPhotoProvider();
    const shots = vi.spyOn(p, "getScreenshots");
    const scans = vi.spyOn(p, "getSimilarGroups");
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    await screen.findByRole("button", { name: "Keep photo 1" });
    expect(scans).toHaveBeenCalledOnce();
    expect(shots).not.toHaveBeenCalled();
    cleanup();
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Screenshots Swipe/ }));
    await screen.findByRole("button", { name: "Keep" });
    expect(shots).toHaveBeenCalledOnce();
    expect(scans).toHaveBeenCalledOnce();
  });

  it("cleans similar video takes separately from photos and deletes only the takes not kept", async () => {
    const p = new MockPhotoProvider();
    const photoScans = vi.spyOn(p, "getSimilarGroups");
    const remove = vi.spyOn(p, "deleteAssets");
    const takes = (await p.getSimilarVideos(30)).groups;
    expect(takes.length).toBeGreaterThan(0);
    expect(takes.every((g) => g.assets.every((a) => a.kind === "video"))).toBe(true);
    expect((await p.getSimilarGroups(30)).some((g) => g.assets.some((a) => a.kind === "video"))).toBe(false);
    expect((await p.getOnThisDay(new Date())).some((a) => a.kind === "video")).toBe(false);
    photoScans.mockClear();
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Videos Keep the best take/ }));
    expect(await screen.findByRole("heading", { name: "Videos to keep" })).toBeInTheDocument();
    for (let i = 0; i < takes.length; i++) {
      fireEvent.click(await screen.findByRole("button", { name: "Keep video 1" }));
      fireEvent.click(screen.getByRole("button", { name: i < takes.length - 1 ? "Next group" : "Finish cleanup" }));
    }
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(photoScans).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith(takes.flatMap((g) => g.assets.slice(1).map((a) => a.id)));
    expect(screen.getByRole("button", { name: /^Clean .+ videos$/ })).toBeInTheDocument();
  });

  it("preserves saved deletion choices after cancellation and reopening", async () => {
    const { rememberGroup, pendingGroupDeletionIds } = await import("@/lib/photos/cleanup-state");
    const p = new MockPhotoProvider();
    for (const group of await p.getSimilarGroups(30)) rememberGroup(group, new Set());
    const pending = pendingGroupDeletionIds();
    const remove = vi.spyOn(p, "deleteAssets").mockRejectedValueOnce(new Error("Deletion cancelled"));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove saved photos" }));
    await screen.findByText("Deletion cancelled");
    expect(pendingGroupDeletionIds()).toEqual(pending);
    cleanup();
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove saved photos" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(remove).toHaveBeenLastCalledWith(pending);
    expect(pendingGroupDeletionIds()).toEqual([]);
  });

  it("waits at a screenshot checkpoint and explicitly requests 50 more", async () => {
    const p = new MockPhotoProvider();
    const getShots = vi.spyOn(p, "getScreenshots");
    const initial = await p.getScreenshots(1);
    getShots.mockResolvedValueOnce(initial);
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Screenshots Swipe/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep" }));
    await screen.findByRole("heading", { name: `No more screenshots for ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}` });
    expect(getShots).toHaveBeenLastCalledWith(10, expect.objectContaining({ date: expect.any(Date) }));
    fireEvent.click(screen.getByRole("button", { name: "Clean more screenshots" }));
    await waitFor(() => expect(getShots).toHaveBeenLastCalledWith(50, { excludeIds: ["ss-0"] }));
    await screen.findByRole("button", { name: "Keep" });
  });

  it("asks to delete screenshots right after the last swipe, before Finish", async () => {
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getScreenshots").mockResolvedValueOnce(await p.getScreenshots(1));
    const remove = vi.spyOn(p, "deleteAssets");
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Screenshots Swipe/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await screen.findByRole("heading", { name: `No more screenshots for ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}` });
    await waitFor(() => expect(remove).toHaveBeenCalledWith(["ss-0"]));
  });

  it("advances exactly one calendar day per tap without automatically scanning ahead", async () => {
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getScreenshots").mockResolvedValue([]);
    const scans = vi.spyOn(p, "getSimilarGroups").mockResolvedValue([]);
    const remove = vi.spyOn(p, "deleteAssets");
    setPhotoProvider(p);
    const initialDate = new Date(2026, 11, 30, 12);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(initialDate);
    // A fixed date covers month and year rollover.
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    await screen.findByRole("heading", { name: "No similar photos on this day" });
    scans.mockClear();
    const expected = new Date(initialDate);
    for (let i = 1; i <= 5; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Clean next day's photos" }));
      await screen.findByRole("heading", { name: "No similar photos on this day" });
      expect(scans).toHaveBeenCalledTimes(i);
      expected.setDate(expected.getDate() + 1);
      const requested = scans.mock.calls.at(-1)?.[1];
      expect(requested && dayKey(requested)).toBe(dayKey(expected));
      await screen.findByRole("heading", { name: "Cleanup complete" });
      expect(scans).toHaveBeenCalledTimes(i);
    }
    expect(screen.queryByRole("button", { name: "Continue to next day" })).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("reviews all years in one session and deletes once after the final group", async () => {
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getScreenshots").mockResolvedValue([]);
    const groups = [2024, 2023].map((year) => ({
      id: `similar-${year}`,
      assets: Array.from({ length: 5 }, (_, i) => ({
        id: `${year}-${i}`, uri: "data:image/jpeg;base64,sample", kind: "photo" as const,
        takenAt: new Date(year, 11, 5, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
      })),
    }));
    const scans = vi.spyOn(p, "getSimilarGroups").mockResolvedValue(groups);
    const remove = vi.spyOn(p, "deleteAssets").mockImplementation(async (ids) => ({ deleted: ids, freedBytes: ids.length * 2048 }));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Next group" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(["2024-1", "2024-2", "2024-3", "2024-4", "2023-1", "2023-2", "2023-3", "2023-4"]);
    expect(scans).toHaveBeenCalledTimes(1);
  });

  it("offers one dated forward action after group cleanup and scans only when tapped", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    const p = new MockPhotoProvider();
    const group = { id: "rollover", assets: Array.from({ length: 2 }, (_, i) => ({
      id: `rollover-${i}`, uri: "data:image/jpeg;base64,sample", kind: "photo" as const,
      takenAt: new Date(2024, 11, 31, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
    })) };
    const scans = vi.spyOn(p, "getSimilarGroups").mockResolvedValueOnce([group]).mockResolvedValue([]);
    vi.spyOn(p, "deleteAssets").mockImplementation(async (ids) => ({ deleted: ids, freedBytes: 2048 }));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByRole("button", { name: "Clean Jan 1 photos" });
    expect(scans).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Clean 5 days before" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clean 5 days ahead" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back home" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clean Jan 1 photos" }));
    await screen.findByRole("heading", { name: "No similar photos on this day" });
    expect(scans).toHaveBeenCalledTimes(2);
    const requested = scans.mock.calls[1]?.[1];
    expect(requested && dayKey(requested)).toBe(dayKey(new Date(2027, 0, 1, 12)));
  });

  it("opens today's screenshot cleanup directly after completing groups", async () => {
    const p = new MockPhotoProvider();
    const group = { id: "switch", assets: Array.from({ length: 2 }, (_, i) => ({
      id: `switch-${i}`, uri: "data:image/jpeg;base64,sample", kind: "photo" as const,
      takenAt: new Date(2024, 11, 19, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
    })) };
    const scans = vi.spyOn(p, "getSimilarGroups").mockResolvedValue([group]);
    const shots = vi.spyOn(p, "getScreenshots");
    vi.spyOn(p, "deleteAssets").mockImplementation(async (ids) => ({ deleted: ids, freedBytes: 2048 }));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clean screenshots" }));
    await screen.findByRole("button", { name: "Keep" });
    expect(shots).toHaveBeenCalledOnce();
    const requested = shots.mock.calls[0]?.[1]?.date;
    expect(requested && dayKey(requested)).toBe(dayKey(new Date()));
    expect(scans).toHaveBeenCalledOnce();
    expect(screen.queryByRole("heading", { name: "Cleanup tasks" })).not.toBeInTheDocument();
  });

  const stuckSetup = (result: (ids: string[]) => { deleted: string[]; freedBytes: number; unavailable?: string[] }) => {
    const p = new MockPhotoProvider();
    const group = { id: "g", assets: Array.from({ length: 3 }, (_, i) => ({
      id: `p-${i}`, uri: "data:image/jpeg;base64,sample", kind: "photo" as const,
      takenAt: new Date(2024, 11, 5, 12, i).toISOString(), sizeBytes: 2048, width: 600, height: 600,
    })) };
    vi.spyOn(p, "getSimilarGroups").mockResolvedValue([group]);
    const remove = vi.spyOn(p, "deleteAssets").mockImplementation(async (ids) => result(ids));
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    return remove;
  };

  it("finishes when marked photos are already gone from the library", async () => {
    const remove = stuckSetup((ids) => ({ deleted: ["p-1"], unavailable: ids.filter((id) => id !== "p-1"), freedBytes: 2048 }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(remove).toHaveBeenCalledWith(["p-1", "p-2"]);
    expect(screen.getByText(/1 items removed/)).toBeInTheDocument();
    expect(pendingGroupDeletionIds()).toEqual([]);
  });

  it("lets the user skip photos that keep failing to delete", async () => {
    stuckSetup(() => ({ deleted: [], freedBytes: 0 }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByText(/Some photos weren't removed/);
    expect(pendingGroupDeletionIds()).toEqual(["p-1", "p-2"]);
    fireEvent.click(screen.getByRole("button", { name: "Skip these photos" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(pendingGroupDeletionIds()).toEqual([]);
  });

  it("recovers a saved 30-photo deletion batch with unavailable photos", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `saved-${i}`);
    localStorage.setItem("rewind.reviewed-groups.v1", JSON.stringify({ reviewed: ids, pending: ids }));
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getSimilarGroups").mockResolvedValue([]);
    const remove = vi.spyOn(p, "deleteAssets").mockResolvedValue({ deleted: ids.slice(0, 29), unavailable: ids.slice(29), freedBytes: 29 * 2048 });
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(screen.getByRole("button", { name: /Group photos Keep/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove saved photos" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(remove).toHaveBeenCalledWith(ids);
    expect(pendingGroupDeletionIds()).toEqual([]);
    expect(screen.getByText(/29 items removed/)).toBeInTheDocument();
  });

  it("keeps choices on a rejected deletion and offers skip without counting removals", async () => {
    const remove = stuckSetup(() => { throw new Error("Deletion cancelled"); });
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByText("Deletion cancelled");
    expect(pendingGroupDeletionIds()).toEqual(["p-1", "p-2"]);
    fireEvent.click(screen.getByRole("button", { name: "Skip these photos" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(screen.getByText(/0 items removed/)).toBeInTheDocument();
    expect(remove).toHaveBeenCalledOnce();
  });
});
