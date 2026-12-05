import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cleanup } from "@/routes/cleanup";
import { setPhotoProvider } from "@/lib/photos/service";
import { MockPhotoProvider } from "@/lib/photos/mock-provider";
import { dayKey } from "@/lib/photos/metrics";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock("@/lib/photos/reminders", () => ({ refreshDailyReminder: vi.fn().mockResolvedValue(undefined) }));

describe("cleanup continuation", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("waits at a screenshot checkpoint and explicitly requests 50 more", async () => {
    const p = new MockPhotoProvider();
    const getShots = vi.spyOn(p, "getScreenshots");
    const initial = await p.getScreenshots(1);
    getShots.mockResolvedValueOnce(initial);
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(await screen.findByRole("button", { name: "Keep" }));
    await screen.findByRole("heading", { name: "Screenshots reviewed" });
    expect(getShots).toHaveBeenLastCalledWith(10, expect.objectContaining({ date: expect.any(Date) }));
    fireEvent.click(screen.getByRole("button", { name: "Swipe 50 more screenshots" }));
    await waitFor(() => expect(getShots).toHaveBeenLastCalledWith(50, { excludeIds: ["ss-0"] }));
    await screen.findByRole("button", { name: "Keep" });
  });

  it("pauses after every day and never scans the next day without Continue", async () => {
    const p = new MockPhotoProvider();
    vi.spyOn(p, "getScreenshots").mockResolvedValue([]);
    const scans = vi.spyOn(p, "getSimilarGroups").mockResolvedValue([]);
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(await screen.findByRole("button", { name: "Finish this day" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clean 5 days before" }));
    const expected = new Date();
    for (let i = 1; i <= 5; i++) {
      await screen.findByRole("button", { name: "Finish this day" });
      expect(scans).toHaveBeenCalledTimes(i + 1);
      expected.setDate(expected.getDate() - 1);
      const requested = scans.mock.calls.at(-1)?.[1];
      expect(requested && dayKey(requested)).toBe(dayKey(expected));
      fireEvent.click(screen.getByRole("button", { name: "Finish this day" }));
      await screen.findByRole("heading", { name: "Cleanup complete" });
      expect(scans).toHaveBeenCalledTimes(i + 1);
      if (i < 5) fireEvent.click(screen.getByRole("button", { name: "Continue to next day" }));
    }
    expect(screen.queryByRole("button", { name: "Continue to next day" })).not.toBeInTheDocument();
  });

  it("deletes one historical day at a time and waits before showing the next year", async () => {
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
    const remove = vi.spyOn(p, "deleteAssets").mockResolvedValue({ deleted: [], freedBytes: 0 });
    setPhotoProvider(p);
    render(<Cleanup />);
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(remove).toHaveBeenCalledWith(["2024-1", "2024-2", "2024-3", "2024-4"]);
    expect(screen.queryByRole("button", { name: "Keep photo 1" })).not.toBeInTheDocument();
    expect(remove).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Continue to next year" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish cleanup" }));
    await screen.findByRole("heading", { name: "Cleanup complete" });
    expect(remove).toHaveBeenLastCalledWith(["2023-1", "2023-2", "2023-3", "2023-4"]);
    expect(scans).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Continue to next year" })).not.toBeInTheDocument();
  });
});