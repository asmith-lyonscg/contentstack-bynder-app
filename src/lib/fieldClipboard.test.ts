import { beforeEach, describe, expect, it } from "vitest";
import {
  ASSET_CLIPBOARD_STORAGE_KEY,
  filterClipboardAssetsByTypes,
  mergePastedAssets,
  parseAssetClipboard,
  readAssetClipboardText,
  serializeAssetClipboard,
  writeAssetClipboardBridge,
  writeAssetClipboardText,
} from "./fieldClipboard";
import { DEFAULT_TRANSFORM, type SavedBynderAsset } from "./types";

const image = (id: string, extras: Partial<SavedBynderAsset> = {}): SavedBynderAsset => ({
  id,
  name: id,
  type: "IMAGE",
  transformBaseUrl: `https://assets.deltafaucet.com/transform/${id}/file`,
  alt: "",
  transform: { ...DEFAULT_TRANSFORM },
  ...extras,
});

describe("serializeAssetClipboard / parseAssetClipboard", () => {
  it("round-trips one asset through the tagged envelope", () => {
    const asset = image("a1b2c3d4-e5f6-7890-abcd-ef1234567890", {
      mirror: true,
      mobile: { transform: { ...DEFAULT_TRANSFORM }, focalPoint: { x: 0.2, y: 0.3 } },
    });
    const text = serializeAssetClipboard(asset);
    const parsed = parseAssetClipboard(text);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe(asset.id);
    expect(parsed[0].mirror).toBe(true);
    expect(parsed[0].transformBaseUrl).toContain("/transform/");
  });

  it("accepts a full field payload and returns its assets", () => {
    const text = JSON.stringify({
      v: 2,
      profile: { id: "largeHero", settings: { desktop: "16:9", mobile: "5:3", quality: 80, format: "webp" } },
      assets: [image("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"), image("ffffffff-0000-1111-2222-333333333333")],
    });
    expect(parseAssetClipboard(text).map((asset) => asset.id)).toEqual([
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      "ffffffff-0000-1111-2222-333333333333",
    ]);
  });

  it("rejects plain URLs and invalid JSON", () => {
    expect(parseAssetClipboard("https://cdn.example/a.jpg")).toEqual([]);
    expect(parseAssetClipboard("{not json")).toEqual([]);
    expect(parseAssetClipboard("")).toEqual([]);
  });

  it("promotes a manual Bynder CDN image from a pasted raw asset", () => {
    const text = JSON.stringify({
      bynderAssetClipboard: 1,
      asset: {
        id: "url-1",
        type: "IMAGE",
        source: "url",
        webImage: {
          url: "https://assets.deltafaucet.com/asset/24c6fbf2-3b38-4307-b2b8-da43a35bdf24/hero.jpg",
        },
        alt: "",
      },
    });
    const [asset] = parseAssetClipboard(text);
    expect(asset.source).toBeUndefined();
    expect(asset.id).toBe("24c6fbf2-3b38-4307-b2b8-da43a35bdf24");
    expect(asset.transformBaseUrl).toBe(
      "https://assets.deltafaucet.com/transform/24c6fbf2-3b38-4307-b2b8-da43a35bdf24/hero.jpg"
    );
  });
});

describe("mergePastedAssets", () => {
  it("appends while under the limit", () => {
    const result = mergePastedAssets({
      current: [image("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")],
      pasted: [image("ffffffff-0000-1111-2222-333333333333"), image("11111111-2222-3333-4444-555555555555")],
      maxLimit: 3,
    });
    expect(result.replaced).toBe(false);
    expect(result.assets.map((asset) => asset.id)).toEqual([
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      "ffffffff-0000-1111-2222-333333333333",
      "11111111-2222-3333-4444-555555555555",
    ]);
  });

  it("replaces the focused asset when at the limit", () => {
    const result = mergePastedAssets({
      current: [
        image("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"),
        image("ffffffff-0000-1111-2222-333333333333"),
      ],
      pasted: [image("11111111-2222-3333-4444-555555555555")],
      maxLimit: 2,
      focusedId: "ffffffff-0000-1111-2222-333333333333",
    });
    expect(result.replaced).toBe(true);
    expect(result.assets.map((asset) => asset.id)).toEqual([
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      "11111111-2222-3333-4444-555555555555",
    ]);
  });

  it("replaces assets[0] on a single-asset field", () => {
    const result = mergePastedAssets({
      current: [image("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")],
      pasted: [image("ffffffff-0000-1111-2222-333333333333")],
      maxLimit: 1,
    });
    expect(result.assets).toHaveLength(1);
    expect(result.assets[0].id).toBe("ffffffff-0000-1111-2222-333333333333");
    expect(result.replaced).toBe(true);
  });
});

describe("filterClipboardAssetsByTypes", () => {
  it("keeps only allowed Compact types", () => {
    const assets = [
      image("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"),
      { id: "v1", type: "VIDEO", webImage: { url: "https://x/a.mp4" } } as SavedBynderAsset,
    ];
    expect(filterClipboardAssetsByTypes(assets, ["IMAGE"]).map((asset) => asset.id)).toEqual([
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    ]);
  });
});

describe("asset clipboard bridge", () => {
  const memory = new Map<string, string>();
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, String(value));
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
  };

  beforeEach(() => {
    memory.clear();
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  });

  it("falls back to localStorage when the system clipboard has a delivery URL", async () => {
    const envelope = serializeAssetClipboard(image("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"));
    writeAssetClipboardBridge(envelope);
    const original = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        readText: async () => "https://cdn.example/delivery.webp",
        writeText: async () => undefined,
      },
    });
    try {
      const text = await readAssetClipboardText();
      expect(text).toBe(envelope);
      expect(parseAssetClipboard(text!).map((asset) => asset.id)).toEqual([
        "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      ]);
    } finally {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: original });
    }
  });

  it("writes the bridge even when clipboard.writeText fails", async () => {
    const envelope = serializeAssetClipboard(image("ffffffff-0000-1111-2222-333333333333"));
    const original = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        readText: async () => {
          throw new Error("denied");
        },
        writeText: async () => {
          throw new Error("denied");
        },
      },
    });
    try {
      await writeAssetClipboardText(envelope);
      expect(localStorage.getItem(ASSET_CLIPBOARD_STORAGE_KEY)).toBe(envelope);
      expect(await readAssetClipboardText()).toBe(envelope);
    } finally {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: original });
    }
  });
});
