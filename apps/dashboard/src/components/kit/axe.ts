import axe from "axe-core";
import { expect } from "vitest";
import "../../styles/tokens.css";
import "../../styles.css";
import "../../styles/kit.css";

export async function expectClean(node: Element = document.body): Promise<void> {
  const result = await axe.run(node, { resultTypes: ["violations"] });
  const summary = result.violations.map((v) => `${v.id}: ${v.help}`).join("\n");
  expect(summary).toBe("");
}
