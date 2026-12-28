import { describe, expect, it } from "vitest";
import { parseResortStatus } from "@/lib/status/parse";
import { TODAY, page } from "../fixtures-status";

describe("resort status board", () => {
  it("reads every lift and piste", () => {
    const r = parseResortStatus(page());
    expect(r?.statuses).toEqual(TODAY);
    expect(r?.liftsOpen).toBe(13);
  });
  it("gives up rather than guessing when the page changes", () => {
    expect(parseResortStatus("<html><body>Manutenzione</body></html>")).toBeNull();
    expect(parseResortStatus(page().replaceAll("aperto", "in funzione"))).toBeNull();
  });
  it("gives up when its count disagrees with the page's own total", () => {
    expect(parseResortStatus(page(undefined, 5))).toBeNull();
  });
});
