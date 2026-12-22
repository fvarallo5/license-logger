// One Playwright spec per desk menu group, against the local stack and seed.
// Usage: BASE_URL=http://127.0.0.1:5173 node e2e/run-groups.mjs
import { readdirSync } from "node:fs";

const dir = new URL("./groups/", import.meta.url);
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".mjs") && name !== "lib.mjs")
  .sort();
let failed = 0;
for (const name of files) {
  try {
    await import(`${new URL(name, dir).href}?run=${name}`);
    console.log(`PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(error instanceof Error ? error.stack : error);
  }
}
if (failed) {
  console.error(`${failed} of ${files.length} menu groups failed`);
  process.exit(1);
}
console.log(`PASS ${files.length} menu groups`);
