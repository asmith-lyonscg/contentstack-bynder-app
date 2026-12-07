import { DEFAULT_FOCAL_POINT, DEFAULT_TRANSFORM, type SavedBynderAsset } from "./types";
import { parseSavedSettings, persistedPayload } from "./settings";
import { promoteSavedAsset } from "./manualUrl";

export const BYNDER_ASSET_CLIPBOARD = 1 as const;

/**
 * Same-origin bridge between Custom Field iframes. Contentstack blocks
 * `clipboard.readText()` in many extension frames; localStorage still works.
 */
export const ASSET_CLIPBOARD_STORAGE_KEY = "bynder-image-settings.assetClipboard";

export type AssetClipboardEnvelope = {
  bynderAssetClipboard: typeof BYNDER_ASSET_CLIPBOARD;
  asset: SavedBynderAsset;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Persist one asset the same way the entry stores it (crop, mobile, identity). */
export function persistedAssetSnapshot(asset: SavedBynderAsset): SavedBynderAsset {
  const payload = persistedPayload({
    v: 2,
    focalPoint: { ...DEFAULT_FOCAL_POINT },
    transform: { ...DEFAULT_TRANSFORM },
    assets: [asset],
  });
  const list = payload.assets;
  if (Array.isArray(list) && list[0] && typeof list[0] === "object") {
    return list[0] as SavedBynderAsset;
  }
  return asset;
}

/** Clipboard JSON for one asset row (no source-field profile). */
export function serializeAssetClipboard(asset: SavedBynderAsset): string {
  const envelope: AssetClipboardEnvelope = {
    bynderAssetClipboard: BYNDER_ASSET_CLIPBOARD,
    asset: persistedAssetSnapshot(asset),
  };
  return JSON.stringify(envelope);
}

/** Store a copied value for Paste in another field iframe on this origin. */
export function writeAssetClipboardBridge(text: string): void {
  try {
    localStorage.setItem(ASSET_CLIPBOARD_STORAGE_KEY, text);
  } catch {
    /* private mode / quota */
  }
}

export function readAssetClipboardBridge(): string | undefined {
  try {
    const value = localStorage.getItem(ASSET_CLIPBOARD_STORAGE_KEY);
    return value?.trim() ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Prefer the system clipboard when available; fall back to the localStorage bridge
 * (and ignore a bare delivery URL left by “Copy URL”).
 */
export async function readAssetClipboardText(): Promise<string | undefined> {
  let fromClipboard: string | undefined;
  try {
    fromClipboard = (await navigator.clipboard.readText())?.trim() || undefined;
  } catch {
    fromClipboard = undefined;
  }
  if (fromClipboard && parseAssetClipboard(fromClipboard).length) return fromClipboard;

  const bridged = readAssetClipboardBridge();
  if (bridged && parseAssetClipboard(bridged).length) return bridged;

  return fromClipboard || bridged;
}

/** Write the envelope to localStorage and best-effort to the system clipboard. */
export async function writeAssetClipboardText(text: string): Promise<void> {
  writeAssetClipboardBridge(text);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* iframe may lack clipboard-write; bridge is enough for same-origin paste */
  }
}

function asSavedAssets(raw: unknown): SavedBynderAsset[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.id === "string")
      .map((item) => item as unknown as SavedBynderAsset);
  }
  if (isRecord(raw) && typeof raw.id === "string") return [raw as unknown as SavedBynderAsset];
  return [];
}

/**
 * Parse Paste value input. Accepts the tagged envelope or a full field payload `{ v, assets }`.
 * Returns promoted assets (Bynder CDN/transform URLs upgraded). Empty when invalid.
 */
export function parseAssetClipboard(text: string): SavedBynderAsset[] {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith("http://") || trimmed.startsWith("https://")) return [];

  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return [];
  }

  let assets: SavedBynderAsset[] = [];

  if (isRecord(raw) && raw.bynderAssetClipboard === BYNDER_ASSET_CLIPBOARD) {
    assets = asSavedAssets(raw.asset);
  } else if (isRecord(raw) && (raw.v === 2 || Array.isArray(raw.assets))) {
    const saved = parseSavedSettings(raw);
    assets = saved.assets ?? [];
  } else if (isRecord(raw) && typeof raw.id === "string") {
    assets = [raw as unknown as SavedBynderAsset];
  }

  return assets.map((asset) => promoteSavedAsset(asset)).filter((asset) => Boolean(asset.id));
}

/** Keep assets whose type is allowed by this field's Compact View config. */
export function filterClipboardAssetsByTypes(
  assets: SavedBynderAsset[],
  allowedTypes: readonly string[] | undefined
): SavedBynderAsset[] {
  if (!allowedTypes?.length) return assets;
  const allowed = new Set(allowedTypes.map((type) => type.toUpperCase()));
  return assets.filter((asset) => allowed.has((asset.type || "IMAGE").toUpperCase()));
}

export type PasteMergeResult = {
  assets: SavedBynderAsset[];
  /** Ids that were newly introduced or replaced in this paste. */
  affectedIds: string[];
  replaced: boolean;
};

/**
 * Merge pasted assets into the current list.
 * Under `maxLimit`: append (trim paste to remaining slots).
 * At limit: replace the focused asset if present, otherwise `assets[0]`.
 */
export function mergePastedAssets(input: {
  current: SavedBynderAsset[];
  pasted: SavedBynderAsset[];
  maxLimit: number;
  focusedId?: string;
}): PasteMergeResult {
  const limit = Math.max(1, Math.floor(input.maxLimit) || 1);
  const pasted = input.pasted.filter((asset) => Boolean(asset.id));
  if (!pasted.length) return { assets: input.current, affectedIds: [], replaced: false };

  const current = input.current.slice();
  if (current.length < limit) {
    const room = limit - current.length;
    const add = pasted.slice(0, room);
    return {
      assets: [...current, ...add],
      affectedIds: add.map((asset) => asset.id),
      replaced: false,
    };
  }

  const replaceId =
    (input.focusedId && current.some((asset) => asset.id === input.focusedId) ? input.focusedId : undefined) ??
    current[0]?.id;
  if (!replaceId) {
    const add = pasted.slice(0, limit);
    return { assets: add, affectedIds: add.map((asset) => asset.id), replaced: true };
  }

  const replacement = pasted[0];
  const next = current.map((asset) => (asset.id === replaceId ? replacement : asset));
  return { assets: next, affectedIds: [replacement.id], replaced: true };
}
