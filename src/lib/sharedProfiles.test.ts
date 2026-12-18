import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSharedProfiles, withSharedProfiles, type AssetStackLike } from "./sharedProfiles";
import type { AppInstallationConfig } from "./types";

/** Test fixtures are raw App Config, which may hold partial profiles. */
const raw = (value: unknown) => value as AppInstallationConfig;

function stackWith(asset: unknown, fetchImpl?: () => Promise<unknown>): AssetStackLike {
  return {
    Asset: () => ({ fetch: fetchImpl ?? (async () => ({ asset })) }),
  };
}

function stubFile(body: string, init: { ok?: boolean; status?: number } = {}) {
  const fetchMock = vi.fn(async () => ({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    text: async () => body,
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const ASSET = { uid: "blt1", url: "https://assets.example/profiles.json" };
const SHARED = JSON.stringify({
  hero: { name: "Hero", desktop: "16:9", mobile: "4:3" },
  banner: { desktop: "21:9", mobile: "4:5" },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadSharedProfiles", () => {
  it("reads the asset URL through the stack and parses the file", async () => {
    const fetchMock = stubFile(SHARED);
    const result = await loadSharedProfiles(stackWith(ASSET), " blt1 ");
    expect(fetchMock).toHaveBeenCalledWith(ASSET.url);
    expect(result.failed).toBe(false);
    expect(result.issues).toEqual([]);
    expect(Object.keys(result.profiles).sort()).toEqual(["banner", "hero"]);
    expect(result.profiles.hero.desktop).toBe("16:9");
  });

  it("accepts the asset wrapped as { asset } or returned bare", async () => {
    stubFile(SHARED);
    const wrapped = await loadSharedProfiles(stackWith(ASSET), "blt1");
    const bare = await loadSharedProfiles(stackWith(undefined, async () => ASSET), "blt1");
    expect(wrapped.failed).toBe(false);
    expect(bare.failed).toBe(false);
  });

  it("fails when no UID is given or the stack is unavailable", async () => {
    expect((await loadSharedProfiles(stackWith(ASSET), "  ")).issues[0]).toMatch(/Enter the profiles asset UID/);
    const none = await loadSharedProfiles(undefined, "blt1");
    expect(none.failed).toBe(true);
    expect(none.issues[0]).toMatch(/not available/);
  });

  it("reports a failed asset lookup", async () => {
    const result = await loadSharedProfiles(
      stackWith(undefined, async () => {
        throw new Error("Not found");
      }),
      "blt9"
    );
    expect(result.failed).toBe(true);
    expect(result.issues[0]).toMatch(/Could not read asset blt9: Not found/);
  });

  it("reports an asset without a file URL", async () => {
    const result = await loadSharedProfiles(stackWith({ uid: "blt1" }), "blt1");
    expect(result.failed).toBe(true);
    expect(result.issues[0]).toMatch(/no file URL/);
  });

  it("reports a non-OK download, including the HTTP status", async () => {
    stubFile("", { ok: false, status: 404 });
    const result = await loadSharedProfiles(stackWith(ASSET), "blt1");
    expect(result.failed).toBe(true);
    expect(result.issues[0]).toMatch(/HTTP 404/);
  });

  it("reports a network error during download", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    const result = await loadSharedProfiles(stackWith(ASSET), "blt1");
    expect(result.failed).toBe(true);
    expect(result.issues[0]).toMatch(/Failed to fetch/);
  });

  it("reports a file that is not JSON", async () => {
    stubFile("{ nope");
    const result = await loadSharedProfiles(stackWith(ASSET), "blt1");
    expect(result.failed).toBe(true);
    expect(result.issues[0]).toMatch(/not valid JSON/);
  });

  it("reports an empty profiles object as a failure", async () => {
    stubFile("{}");
    const result = await loadSharedProfiles(stackWith(ASSET), "blt1");
    expect(result.failed).toBe(true);
    expect(result.issues[0]).toMatch(/has no profiles/);
  });

  it("keeps valid profiles and lists the invalid ones", async () => {
    stubFile(JSON.stringify({ hero: { desktop: "16:9", mobile: "4:3" }, bad: { desktop: "nope", mobile: "1:1" } }));
    const result = await loadSharedProfiles(stackWith(ASSET), "blt1");
    expect(result.failed).toBe(false);
    expect(Object.keys(result.profiles)).toEqual(["hero"]);
    expect(result.issues.some((issue) => issue.includes("bad"))).toBe(true);
  });

  it("flags a duplicate profile key in the file", async () => {
    stubFile('{"hero":{"desktop":"16:9","mobile":"4:3"},"hero":{"desktop":"1:1","mobile":"1:1"}}');
    const result = await loadSharedProfiles(stackWith(ASSET), "blt1");
    expect(result.issues.some((issue) => /used more than once/.test(issue))).toBe(true);
  });
});

describe("withSharedProfiles", () => {
  it("returns App Config untouched when no asset UID is set", async () => {
    const fetchMock = stubFile(SHARED);
    const config = raw({ profiles: { hero: { desktop: "16:9", mobile: "4:3" } } });
    const result = await withSharedProfiles(config, stackWith(ASSET));
    expect(result).toEqual({ config, issues: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("merges asset profiles over inline profiles, with the asset winning on matching keys", async () => {
    stubFile(SHARED);
    const config = raw({
      profilesAssetUid: "blt1",
      profiles: {
        hero: { name: "Old hero", desktop: "2:1", mobile: "1:1" },
        inlineOnly: { desktop: "1:1", mobile: "1:1" },
      },
    });
    const result = await withSharedProfiles(config, stackWith(ASSET));
    expect(result.issues).toEqual([]);
    const profiles = result.config.profiles ?? {};
    expect(Object.keys(profiles).sort()).toEqual(["banner", "hero", "inlineOnly"]);
    expect((profiles.hero as { desktop: string }).desktop).toBe("16:9");
    expect((profiles.inlineOnly as { desktop: string }).desktop).toBe("1:1");
  });

  it("keeps inline profiles and reports the issue when the asset fails", async () => {
    stubFile("", { ok: false, status: 500 });
    const config = raw({ profilesAssetUid: "blt1", profiles: { hero: { desktop: "16:9", mobile: "4:3" } } });
    const result = await withSharedProfiles(config, stackWith(ASSET));
    expect(result.config.profiles).toEqual(config.profiles);
    expect(result.issues[0]).toMatch(/HTTP 500/);
  });

  it("uses the asset profiles when there are no inline profiles", async () => {
    stubFile(SHARED);
    const result = await withSharedProfiles(raw({ profilesAssetUid: "blt1" }), stackWith(ASSET));
    expect(Object.keys(result.config.profiles ?? {}).sort()).toEqual(["banner", "hero"]);
  });
});
