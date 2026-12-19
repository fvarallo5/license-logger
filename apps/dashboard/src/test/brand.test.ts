import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const styles = readFileSync(join(root, "src/styles.css"), "utf8");
const tokens = readFileSync(join(root, "src/styles/tokens.css"), "utf8");
const ofl = readFileSync(join(root, "public/fonts/OFL.txt"), "utf8");

/** Color literals belong in tokens.css. `#main` is an element id, not a color. */
function colorLiterals(css: string): string[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const hits: string[] = [];
  const re = /#([0-9a-fA-F]{3,8})\b|(?:rgb|hsl)a?\(/gi;
  for (const match of stripped.matchAll(re)) {
    if (match[1]?.toLowerCase() === "main") continue;
    hits.push(`${match[0]} @${match.index}`);
  }
  return hits;
}

const uxTokens = [
  "--brand",
  "--brand-hover",
  "--brand-ink",
  "--brand-soft",
  "--on-brand",
  "--bg",
  "--surface",
  "--ink",
  "--muted",
  "--line",
  "--ok",
  "--ok-soft",
  "--warn",
  "--warn-soft",
  "--bad",
  "--bad-soft",
  "--info",
  "--info-soft",
  "--lane-1",
  "--lane-8",
];

describe("brand colors", () => {
  it("keeps hex, rgb( and hsl( literals out of styles.css", () => {
    expect(colorLiterals(styles)).toEqual([]);
  });

  it("defines the UX plan tokens for light, dark and Auto", () => {
    for (const name of uxTokens) expect(tokens).toContain(`${name}:`);
    expect(tokens).toContain('[data-theme="dark"]');
    expect(tokens).toContain("prefers-color-scheme: dark");
    expect(tokens).toContain(':root:not([data-theme="light"])');
  });
});

describe("sidebar and type", () => {
  it("sticks the sidebar for the full dynamic viewport and paints the active item in brand", () => {
    const block = styles.match(/\.sidebar \{[^}]+\}/)?.[0] ?? "";
    expect(block).toContain("position: sticky");
    expect(block).toContain("top: 0");
    expect(block).toContain("height: 100dvh");
    const active = styles.match(/\.side-link\.active \{[^}]+\}/)?.[0] ?? "";
    expect(active).toContain("var(--brand-soft)");
    expect(active).toContain("var(--brand-ink)");
  });

  it("uses self-hosted Poppins for headings and the wordmark", () => {
    expect(styles).toContain('url("/fonts/Poppins-SemiBold.woff2")');
    expect(styles).toContain('url("/fonts/Poppins-Bold.woff2")');
    expect(styles).toContain("font-display: swap");
    expect(styles).toMatch(/h1,\s*h2,\s*h3,\s*\.wordmark \{[^}]*Poppins/);
    const semi = readFileSync(join(root, "public/fonts/Poppins-SemiBold.woff2"));
    const bold = readFileSync(join(root, "public/fonts/Poppins-Bold.woff2"));
    expect(semi.byteLength).toBeGreaterThan(1000);
    expect(bold.byteLength).toBeGreaterThan(1000);
    expect(ofl).toMatch(/SIL Open Font License/i);
  });
});
