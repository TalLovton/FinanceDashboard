import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const run = (dir: string) => spawnSync("bash", ["scripts/check-design-tokens.sh", dir], { encoding: "utf8" });

describe("check:ds", () => {
  it("fails on a file with raw colours, physical classes, arbitrary values and inline colours", () => {
    const r = run("scripts/fixtures/bad");
    expect(r.status).toBe(1);
    for (const k of ["colour literal", "physical direction", "physical text alignment", "arbitrary Tailwind", "inline style"]) {
      expect(r.stdout).toContain(k);
    }
  });
  it("passes on logical, token-only classes", () => {
    expect(run("scripts/fixtures/good").status).toBe(0);
  });
  it("passes on the real source tree", () => {
    const r = run("src");
    expect(r.stdout + r.stderr).toContain("check:ds ok");
    expect(r.status).toBe(0);
  });
});
