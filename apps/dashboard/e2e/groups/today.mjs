import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/", "Today", async (page) => {
  await page.getByRole("heading", { name: "Needs Attention" }).waitFor();
  await page.getByRole("link", { name: "See all" }).click();
  await page.getByRole("heading", { level: 1, name: "Needs Attention" }).waitFor();
  await page.getByRole("link", { name: /Sign-Offs, \d+ waiting/ }).waitFor();
});
