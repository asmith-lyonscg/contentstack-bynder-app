import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseRenderProfiles } from "./profiles";

// Guards the file uploaded as the shared profiles asset (npm run profiles:sync).
describe("profiles/shared-profiles.json", () => {
  it("parses with no errors and keeps every profile", () => {
    const text = readFileSync(join(process.cwd(), "profiles", "shared-profiles.json"), "utf8");
    const parsed = parseRenderProfiles(text, "profiles asset");
    expect(parsed.errors).toEqual([]);
    expect(Object.keys(parsed.profiles)).toHaveLength(Object.keys(JSON.parse(text)).length);
  });
});
