import { describe, expect, it } from "vitest";
import {
  additionalDisplayValue,
  additionalFieldIssues,
  formatSummaryCells,
} from "./additionalFields";
import type { AdditionalFieldDefinition, SavedBynderAsset } from "./types";

const tier: AdditionalFieldDefinition = {
  property: "tier",
  type: "enum",
  label: "Tier",
  options: [
    { value: 1, label: "One" },
    { value: 2, label: "Two" },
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
});
