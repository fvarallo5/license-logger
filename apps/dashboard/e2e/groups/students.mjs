import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/students", "Students", async (page) => {
  await page.getByRole("tab", { name: "Enrolled" }).waitFor();
  await page.getByText("Maya Lopez").first().waitFor();
  await page.getByRole("link", { name: "Maya Lopez" }).first().click();
  await page.getByRole("heading", { level: 1, name: "Maya Lopez" }).waitFor();
  await page.getByRole("tab", { name: "Overview" }).waitFor();
});
