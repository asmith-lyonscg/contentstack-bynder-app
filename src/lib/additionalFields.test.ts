import { describe, expect, it } from "vitest";
import {
  additionalDisplayValue,
  additionalFieldIssues,
  applyAdditionalValue,
  formatSummaryCells,
  nextUniqueEnumSeed,
  takenAdditionalValues,
} from "./additionalFields";
import type { AdditionalFieldDefinition, SavedBynderAsset } from "./types";

const tier: AdditionalFieldDefinition = {
  property: "tier",
  type: "enum",
  label: "Tier",
  options: [
    { value: 1, label: "One", isDefault: true },
    { value: 2, label: "Two" },
    { value: 3, label: "Three" },
  ],
  showInSummary: true,
  required: true,
  unique: true,
};

describe("additionalField helpers", () => {
  it("formats enum labels for summary display", () => {
    expect(additionalDisplayValue(tier, 2)).toBe("Two");
    expect(additionalDisplayValue(tier, 9)).toBe("9");
  });

  it("flags missing required and duplicate unique values", () => {
    const assets: SavedBynderAsset[] = [
      { id: "a", additional: { tier: 1 } },
      { id: "b", additional: { tier: 1 } },
      { id: "c" },
    ];
    expect(additionalFieldIssues([tier], assets)).toEqual([
      "“Tier” is required on every asset (1 missing).",
      "“Tier” must be unique across assets.",
    ]);
  });

  it("builds summary cells from showInSummary fields", () => {
    const cells = formatSummaryCells(
      [tier, { property: "caption", type: "string", label: "Caption" }],
      [{ id: "a", additional: { tier: 1, caption: "Hero" } }]
    );
    expect(cells).toEqual({ a: { tier: "One" } });
  });

  it("seeds unique+required enums with isDefault then the next free option", () => {
    expect(nextUniqueEnumSeed(tier, new Set())).toBe(1);
    expect(nextUniqueEnumSeed(tier, new Set(["1"]))).toBe(2);
    expect(nextUniqueEnumSeed(tier, new Set(["1", "2"]))).toBe(3);
    expect(nextUniqueEnumSeed(tier, new Set(["1", "2", "3"]))).toBeUndefined();
  });

  it("lists taken additional values excluding the focused asset", () => {
    const assets: SavedBynderAsset[] = [
      { id: "a", additional: { tier: 1 } },
      { id: "b", additional: { tier: 2 } },
    ];
    expect([...takenAdditionalValues(tier, assets, "b")]).toEqual(["1"]);
    expect([...takenAdditionalValues(tier, assets)]).toEqual(["1", "2"]);
  });

  it("swaps unique enum values when the chosen option is already used", () => {
    const assets: SavedBynderAsset[] = [
      { id: "a", additional: { tier: 1 } },
      { id: "b", additional: { tier: 2 } },
    ];
    expect(applyAdditionalValue(assets, "b", tier, 1)).toEqual([
      { id: "a", additional: { tier: 2 } },
      { id: "b", additional: { tier: 1 } },
    ]);
  });
});
