import { afterEach, describe, expect, it, vi } from "vitest";
import { exportFilename, saveBlob } from "./download";

afterEach(() => vi.restoreAllMocks());

describe("export download", () => {
  it("names the file by date and an alphanumeric source only", () => {
    expect(exportFilename("2026-12-15")).toBe("finance-export-2026-12-15.csv");
    expect(exportFilename("2026-12-15", "C1")).toBe("finance-export-2026-12-15-C1.csv");
    expect(exportFilename("2026-12-15", "../../x y")).toBe("finance-export-2026-12-15-xy.csv");
  });

  it("saves through a temporary link and releases the object URL", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:test");
    const revoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    saveBlob(new Blob(["a"]), "x.csv");
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector("a[download]")).toBeNull(); // the link is removed again
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:test");
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
