import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";
vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));
const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");
beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
});
afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});
describe("Skills checklist", () => {
  it("shows skills on student detail", async () => {
    render(
      <MemoryRouter initialEntries={["/students/s-1"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText(/Skills and Road-Test Readiness/i)).toBeTruthy(), { timeout: 3000 });
    expect(await screen.findByText("Skills Practiced")).toBeTruthy();
    expect((await screen.findAllByText("Not practiced yet")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/Practiced 1 time/)).length).toBeGreaterThan(0);
  });

  it("hides the picker on a signed drive and the save is refused", async () => {
    const { SkillPicker } = await import("../components/SkillPicker");
    const { demo } = await import("../demo/data");
    const { setDriveSkills } = await import("../lib/api");
    const view = render(<SkillPicker schoolId={demo.school} selected={[]} onChange={() => {}} locked />);
    expect(view.container.querySelector("[data-testid=skill-picker]")).toBeNull();
    view.unmount();
    const drive = demo.tables.drives.find((row) => row.id === "d-0");
    if (!drive) throw new Error("missing demo drive");
    const row = drive as { status: string };
    const previous = row.status;
    row.status = "signed";
    try {
      await expect(setDriveSkills(createMockClient(), "d-0", ["sk-parallel"])).rejects.toThrow(/signed and locked/);
    } finally {
      row.status = previous;
    }
  });
});
