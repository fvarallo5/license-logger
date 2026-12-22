import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/school/settings", "Settings", async (page) => {
  await page.getByRole("link", { name: "School Profile" }).waitFor();
  await page.getByRole("link", { name: "Integrations" }).click();
  await page.getByRole("heading", { level: 1, name: "Integrations" }).waitFor();
});
