import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/school/staff", "Staff", async (page) => {
  await page.getByText("Jordan Hale").waitFor();
  await page.getByText("Dana Reyes").waitFor();
  await page.getByRole("columnheader", { name: "Role" }).waitFor();
});
