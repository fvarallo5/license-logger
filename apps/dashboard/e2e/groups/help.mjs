import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/help", "Help", async (page) => {
  await page.getByText("How-to articles for the desk will live here.").waitFor();
  await page.getByRole("complementary", { name: "School" }).getByRole("link", { name: "Help" }).waitFor();
});
