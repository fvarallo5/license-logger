import { check } from "./lib.mjs";

await check("jordan@greenlight.example", "/my-pay", "My Pay", async (page) => {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My Pay" }).waitFor();
});
