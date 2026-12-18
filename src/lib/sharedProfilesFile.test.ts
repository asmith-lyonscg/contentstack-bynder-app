import { describe, expect, it } from "vitest";
import sharedProfiles from "../../profiles/shared-profiles.json";
import { parseRenderProfiles } from "./profiles";

// Guards the file uploaded as the shared profiles asset (npm run profiles:sync).
describe("profiles/shared-profiles.json", () => {
  it("parses with no errors and keeps every profile", () => {
    const parsed = parseRenderProfiles(sharedProfiles, "profiles asset");
    expect(parsed.errors).toEqual([]);
    expect(Object.keys(parsed.profiles)).toHaveLength(Object.keys(sharedProfiles).length);
  });
});
