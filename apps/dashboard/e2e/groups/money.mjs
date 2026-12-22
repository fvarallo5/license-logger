import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/money/invoices", "Invoices & Payments", async (page) => {
  await page.getByText("GL-1001").waitFor();
  await page.getByRole("tab", { name: "Packages" }).click();
  await page.getByRole("heading", { level: 1, name: "Packages" }).waitFor();
  await page.getByText("6-hour BTW").waitFor();
  await page.getByRole("tab", { name: "Instructor Pay" }).click();
  await page.getByRole("heading", { level: 1, name: "Instructor Pay" }).waitFor();
});
