import { describe, expect, it } from "vitest";
import { FEATURED_REGION_IDS, REGIONS, isRegionId, regionForCoordinate } from "@/lib/config/regions";

describe("sectors", () => {
  it.each(FEATURED_REGION_IDS)("places the middle of %s in itself", (id) => expect(regionForCoordinate(REGIONS[id].center)).toBe(id));
  it("knows the main stations", () => {
    expect(regionForCoordinate([7.5830181, 44.1974851])).toBe("limone-sole");
    expect(regionForCoordinate([7.5720622, 44.1658332])).toBe("quota-1400");
    expect(regionForCoordinate([7.5536363, 44.1668364])).toBe("limonetto");
  });
  it("rejects names that aren't sectors", () => { expect(isRegionId("constructor")).toBe(false); expect(isRegionId("full")).toBe(true); });
});
