import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const rail = readFileSync(join(root, "src/styles/rail.css"), "utf8");
const tokens = readFileSync(join(root, "src/styles/tokens.css"), "utf8");

function block(selector: string): string {
  const start = rail.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const open = rail.indexOf("{", start);
  const close = rail.indexOf("}", open);
  return rail.slice(open + 1, close);
}

describe("narrow rail", () => {
  it("keeps an 84px rail, 12px labels, and a 44px hit area", () => {
    expect(tokens).toMatch(/--rail-w:\s*84px/);
    const item = block(".rail-item {");
    expect(item).toMatch(/width:\s*76px/);
    expect(item).toMatch(/min-width:\s*44px/);
    expect(item).toMatch(/min-height:\s*44px/);
    const label = block(".rail-label {");
    expect(label).toMatch(/font-size:\s*12px/);
    expect(label).toMatch(/font-weight:\s*600/);
    expect(label).toMatch(/white-space:\s*nowrap/);
    expect(label).toMatch(/text-overflow:\s*ellipsis/);
    const column = block(".rail {");
    expect(column).toMatch(/width:\s*var\(--rail-w\)/);
    expect(column).toContain("position: sticky");
    expect(column).toContain("padding: 12px 4px");
    expect(column).toContain("border-right: 1px solid var(--line)");
    expect(column).toContain("background: var(--surface)");
    expect(rail).toContain("@media (max-width: 767px)");
    expect(block(".topbar {")).toMatch(/height:\s*56px/);
  });

  it("swaps the rail for a phone dock with 44px targets and safe-area insets under 768px", () => {
    expect(rail).toContain("@media (max-width: 767px)");
    expect(block(".phone-dock a,")).toMatch(/min-height:\s*44px/);
    expect(block(".phone-dock {")).toContain("env(safe-area-inset-bottom)");
    expect(block(".phone-sheet {")).toContain("env(safe-area-inset-bottom)");
  });
});
