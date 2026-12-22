import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/school/fleet", "Cars & Lots", async (page) => {
  await page.getByText("Red Civic").first().waitFor();
  await page.getByRole("tab", { name: "Lots" }).click();
  await page.getByText("Green Light lot").waitFor();
});
