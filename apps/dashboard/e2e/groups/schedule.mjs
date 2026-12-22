import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/schedule", "Schedule", async (page) => {
  await page.getByRole("tab", { name: "Calendar" }).waitFor();
  await page.getByRole("tab", { name: /Requests/ }).click();
  await page.getByRole("heading", { level: 1, name: "Requests" }).waitFor();
  await page.getByText("Casey Nguyen").first().waitFor();
  await page.getByRole("tab", { name: "Availability" }).click();
  await page.getByRole("heading", { level: 1, name: "Availability" }).waitFor();
});
