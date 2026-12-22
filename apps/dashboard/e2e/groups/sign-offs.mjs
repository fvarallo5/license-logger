import { check } from "./lib.mjs";

await check("owner@greenlight.example", "/sign-offs", "Sign-Offs", async (page) => {
  await page.getByRole("button", { name: /Waiting on school/ }).waitFor();
  await page.getByText("Casey Nguyen").first().waitFor();
  await page.getByRole("button", { name: "Waiting on family" }).click();
  await page.getByText("Maya Lopez").first().waitFor();
});
