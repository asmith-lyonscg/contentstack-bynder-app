import {
  parseBynderAsset,
  assetPixelSize,
  cleanAdditionalValues,
  cleanVideoPlayback,
  isDocumentAsset,
  isManualUrlAsset,
  isVideoAsset,
  documentThumbnailUrl,
  resolveDocumentFileUrl,
  slimPersistedAssets,
  stripBynderDownloadParam,
  withBynderDownloadParam,
} from "./bynder/parseAsset";
import { normalizeFocalPoint } from "./bynder/composeDatUrl";
import {
  applyProfileTransform,
  asProfileSettings,
  originalProfileSettings,
  profileOperation,
  viewportAssetSize,
} from "./profiles";
import {
  DEFAULT_FOCAL_POINT,
  DEFAULT_TRANSFORM,
  type AdditionalFieldDefinition,
  type BynderImageSettings,
  type ExtendBackgroundMode,
  type FocalPoint,
  type MobileViewportSettings,
  type OriginalAssetSize,
  type ProfileSettings,
  type SavedBynderAsset,
  type TransformSettings,
  type ViewportCropSettings,
} from "./types";
import {
  resolveActiveViewport,
  savedAssetById,
  stripMatchingMobile,
  viewportCropsEqual,
} from "./viewportCrop";
import { nextUniqueEnumSeed } from "./additionalFields";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asPositiveInt(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

function asFocalPoint(value: unknown): FocalPoint {
  if (!isRecord(value)) return { ...DEFAULT_FOCAL_POINT };
  return normalizeFocalPoint({
    x: typeof value.x === "number" ? value.x : Number(value.x),
    y: typeof value.y === "number" ? value.y : Number(value.y),
  });
}

function asExtendBackground(value: unknown): ExtendBackgroundMode | null {
  if (
    value === "auto" ||
    value === "transparent" ||
    value === "neutral" ||
    value === "white" ||
    value === "custom" ||
    value === "black"
  ) {
    return value;
  }
  return null;
}

/**
 * Author choices from an in-memory `transform` or the flat v2 keys. Aspect, format, and quality
 * start at the defaults; `buildSettingsPayload` replaces them with the profile's.
 */
function asTransform(value: unknown): TransformSettings {
  const raw = isRecord(value) ? value : {};
  const operation = profileOperation(
    typeof raw.operation === "string" ? raw.operation : null
  );
  const extendBackground = operation === "fit" ? asExtendBackground(raw.extendBackground) : null;
  const extendBackgroundColor = typeof raw.extendBackgroundColor === "string" ? raw.extendBackgroundColor : null;
  return {
    ...DEFAULT_TRANSFORM,
    operation,
    ...(extendBackground && extendBackground !== "auto" ? { extendBackground } : {}),
    ...(extendBackground === "custom" && extendBackgroundColor ? { extendBackgroundColor } : {}),
  };
}

function asViewportCrop(value: unknown): ViewportCropSettings | undefined {
  if (!isRecord(value)) return undefined;
  const nested = isRecord(value.transform) ? value.transform : undefined;
  if (!isRecord(value.focalPoint) && !nested && typeof value.operation !== "string") return undefined;
  return {
    focalPoint: asFocalPoint(value.focalPoint),
    transform: asTransform(nested ?? value),
    ...(value.mirror === true ? { mirror: true } : {}),
  };
}

function asOriginalSize(record: Record<string, unknown>, raw?: unknown): OriginalAssetSize {
  const measured = raw === undefined ? {} : assetPixelSize(raw);
  const width = asPositiveInt(record.origWidth) ?? asPositiveInt(measured.width);
  const height = asPositiveInt(record.origHeight) ?? asPositiveInt(measured.height);
  const next: OriginalAssetSize = {};
  if (width) next.origWidth = width;
  if (height) next.origHeight = height;
  return next;
}

type MobileIdentity = Pick<
  MobileViewportSettings,
  "id" | "name" | "type" | "transformBaseUrl" | "webImage" | "url" | "source"
> &
  OriginalAssetSize;

function asMobileIdentity(value: unknown): MobileIdentity | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id) return undefined;
  const webImage = asWebImage(value.webImage);
  const next: MobileIdentity = { id: value.id };
  if (typeof value.name === "string" && value.name) next.name = value.name;
  if (typeof value.type === "string" && value.type) next.type = value.type;
  if (value.source === "url") next.source = "url";
  if (typeof value.transformBaseUrl === "string" && value.transformBaseUrl) next.transformBaseUrl = value.transformBaseUrl;
  if (typeof value.url === "string" && value.url) next.url = value.url;
  if (webImage && !next.transformBaseUrl) next.webImage = webImage;
  Object.assign(next, asOriginalSize(value));
  return next;
}

function asMobileViewport(value: unknown): MobileViewportSettings | undefined {
  if (!isRecord(value)) return undefined;
  const crop = asViewportCrop(value);
  const identity = asMobileIdentity(value) ?? asMobileIdentity(value.asset);
  const video = cleanVideoPlayback(value.video);
  if (!crop && !identity && !video) return undefined;
  return {
    focalPoint: crop?.focalPoint ?? { ...DEFAULT_FOCAL_POINT },
    transform: crop?.transform ?? { ...DEFAULT_TRANSFORM },
    ...(crop?.mirror ? { mirror: true as const } : {}),
    ...identity,
    alt: typeof value.alt === "string" ? value.alt : undefined,
    ...(video ? { video } : {}),
  };
}

function asWebImage(value: unknown, fallback?: string): { url: string } | undefined {
  if (isRecord(value) && typeof value.url === "string" && value.url) return { url: value.url };
  if (typeof value === "string" && value) return { url: value };
  if (fallback) return { url: fallback };
  return undefined;
}

export function asSavedAsset(raw: unknown, additionalProperties?: readonly string[]): SavedBynderAsset | null {
  const parsed = parseBynderAsset(raw);
  if (!parsed) return null;
  const record = isRecord(raw) ? raw : {};

  if (isDocumentAsset(parsed) || isDocumentAsset(record as unknown as SavedBynderAsset)) {
    const manual = record.source === "url" || parsed.source === "url";
    const fileUrl =
      (typeof record.url === "string" && record.url) ||
      resolveDocumentFileUrl(raw) ||
      undefined;
    const next: SavedBynderAsset = {
      id: parsed.id,
      name: parsed.name,
      type: "DOCUMENT",
      ...(manual ? { source: "url" as const } : {}),
    };
    if (fileUrl) {
      next.url = manual ? fileUrl : stripBynderDownloadParam(fileUrl);
    }
    if (!manual && typeof record.downloadUrl === "string" && record.downloadUrl) {
      next.downloadUrl = record.downloadUrl;
    }
    if (typeof record.thumbnail === "string" && record.thumbnail) next.thumbnail = record.thumbnail;
    if (manual && typeof record.alt === "string") next.alt = record.alt;
    if (manual && isRecord(record.mobile)) next.mobile = asMobileViewport(record.mobile);
    if (manual && record.differentMobileAsset === true) next.differentMobileAsset = true;
    copyAuthorProperties(next, record, additionalProperties);
    return next;
  }

  const files = isRecord(record.files) ? record.files : {};
  const crop = asViewportCrop(record);
  const mobile = isRecord(record.mobile) ? asMobileViewport(record.mobile) : undefined;
  const webImage =
    asWebImage(record.webImage) ??
    asWebImage(files.webImage, parsed.transformBaseUrl ? undefined : parsed.sourceUrl);
  const transformBaseUrl =
    (typeof record.transformBaseUrl === "string" && record.transformBaseUrl) ||
    (typeof files.transformBaseUrl === "string" && files.transformBaseUrl) ||
    parsed.transformBaseUrl;
  const manual = record.source === "url" || parsed.source === "url";
  const next: SavedBynderAsset = {
    id: parsed.id,
    name: parsed.name,
    type: parsed.type,
    ...(manual ? { source: "url" as const } : {}),
    alt: typeof record.alt === "string" ? record.alt : parsed.alt,
    transformBaseUrl: manual ? undefined : transformBaseUrl,
    webImage,
    ...asOriginalSize(record, raw),
    ...(manual
      ? {}
      : {
          focalPoint: crop?.focalPoint ?? { ...DEFAULT_FOCAL_POINT },
          transform: crop?.transform ?? { ...DEFAULT_TRANSFORM },
          ...(crop?.mirror ? { mirror: true as const } : {}),
        }),
    mobile,
    differentMobileAsset: record.differentMobileAsset === true ? true : undefined,
  };
  const video = cleanVideoPlayback(record.video);
  if (video) next.video = video;
  copyAuthorProperties(next, record, additionalProperties);
  return stripMatchingMobile(next) as SavedBynderAsset;
}

function isAuthorValue(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
}

function copyAuthorProperties(
  next: SavedBynderAsset,
  record: Record<string, unknown>,
  names?: readonly string[]
) {
  const nested = cleanAdditionalValues(record.additional) ?? {};
  const keys = names ?? Object.keys(nested);
  const additional: Record<string, string | number | boolean> = {};
  for (const key of keys) {
    const direct = record[key];
    const value = isAuthorValue(direct) ? direct : nested[key];
    if (typeof value === "string" && value === "") continue;
    if (isAuthorValue(value)) additional[key] = value;
  }
  if (Object.keys(additional).length) next.additional = additional;
  else delete next.additional;
}

type AuthorFieldSpec = Pick<AdditionalFieldDefinition, "property" | "type" | "options" | "required" | "unique">;

/** Puts configured additionalFields under `additional`. Booleans default to false; enum `isDefault` seeds when missing. */
export function applyAuthorFields(
  asset: SavedBynderAsset,
  fields: readonly AuthorFieldSpec[],
  usedByProperty?: Map<string, Set<string>>
): SavedBynderAsset {
  if (!fields.length) return asset;
  const root = asset as unknown as Record<string, unknown>;
  const nested = cleanAdditionalValues(asset.additional) ?? {};
  const additional: Record<string, string | number | boolean> = {};
  for (const field of fields) {
    const direct = root[field.property];
    const value = isAuthorValue(direct) ? direct : nested[field.property];
    if (typeof value === "string" && value === "") {
      /* fall through to seed */
    } else if (isAuthorValue(value)) {
      additional[field.property] = value;
      continue;
    } else if (field.type === "boolean") {
      additional[field.property] = false;
      continue;
    }

    if (field.type === "enum") {
      if (field.required && field.unique) {
        const used = usedByProperty?.get(field.property) ?? new Set<string>();
        const seed = nextUniqueEnumSeed(field as AdditionalFieldDefinition, used);
        if (seed !== undefined) additional[field.property] = seed;
      } else {
        const fallback = field.options?.find((option) => option.isDefault)?.value;
        if (fallback !== undefined) additional[field.property] = fallback;
      }
    }
  }
  const next: SavedBynderAsset = { ...asset };
  for (const field of fields) delete (next as unknown as Record<string, unknown>)[field.property];
  if (Object.keys(additional).length) next.additional = additional;
  else delete next.additional;
  if (usedByProperty) {
    for (const field of fields) {
      if (!field.unique) continue;
      const stored = next.additional?.[field.property];
      if (!isAuthorValue(stored) || (typeof stored === "string" && stored === "")) continue;
      const used = usedByProperty.get(field.property) ?? new Set<string>();
      used.add(String(stored));
      usedByProperty.set(field.property, used);
    }
  }
  return next;
}

/** Apply author fields in list order so unique+required enums seed the next free option. */
export function applyAuthorFieldsToAssets(
  assets: SavedBynderAsset[] | undefined,
  fields: readonly AuthorFieldSpec[]
): SavedBynderAsset[] | undefined {
  if (!assets?.length) return assets;
  if (!fields.length) return assets;
  const usedByProperty = new Map<string, Set<string>>();
  return assets.map((asset) => applyAuthorFields(asset, fields, usedByProperty));
}

export function asSavedAssets(value: unknown, additionalProperties?: readonly string[]): SavedBynderAsset[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const assets = value
    .map((item) => asSavedAsset(item, additionalProperties))
    .filter((item): item is SavedBynderAsset => Boolean(item));
  return assets;
}

export function defaultTransform(): TransformSettings {
  return { ...DEFAULT_TRANSFORM };
}

export function emptySettings(): BynderImageSettings {
  return {
    v: 2,
    focalPoint: { ...DEFAULT_FOCAL_POINT },
    transform: defaultTransform(),
  };
}

function liveFromAsset(asset: SavedBynderAsset | undefined, viewport: "desktop" | "mobile"): Pick<
  BynderImageSettings,
  "focalPoint" | "transform" | "mirror" | "alt" | "activeAssetId"
> {
  const slice = viewport === "mobile" ? asset?.mobile ?? asset : asset;
  return {
    activeAssetId: asset?.id,
    focalPoint: slice?.focalPoint ?? { ...DEFAULT_FOCAL_POINT },
    transform: slice?.transform ?? defaultTransform(),
    ...(slice?.mirror ? { mirror: true } : {}),
    alt:
      viewport === "mobile" && asset?.mobile?.id
        ? typeof asset.mobile.alt === "string"
          ? asset.mobile.alt
          : undefined
        : typeof asset?.alt === "string"
          ? asset.alt
          : undefined,
  };
}

export function parseSavedSettings(raw: unknown): BynderImageSettings {
  const base = emptySettings();
  if (!isRecord(raw) || Object.keys(raw).length === 0) return base;

  const next: BynderImageSettings = {
    ...base,
    assets: asSavedAssets(raw.assets),
  };
  const savedProfile = readSavedProfile(raw);
  if (savedProfile.profile) next.profile = savedProfile.profile;
  if (savedProfile.profileSettings) next.profileSettings = savedProfile.profileSettings;
  return next;
}

/** Entries store `profile: { id?, settings }`. */
function readSavedProfile(raw: Record<string, unknown>): { profile?: string; profileSettings?: ProfileSettings } {
  const nested = isRecord(raw.profile) ? raw.profile : undefined;
  if (!nested) return {};
  const id = typeof nested.id === "string" ? nested.id.trim() : "";
  const profileSettings = asProfileSettings(nested.settings);
  return {
    ...(id ? { profile: id } : {}),
    ...(profileSettings ? { profileSettings } : {}),
  };
}

/** Saved per viewport: Fill or Fit, a focal point only when it is not the center, and mirror only when on. */
function persistedCrop(slice: ViewportCropSettings): Record<string, unknown> {
  const transform = slice.transform ?? DEFAULT_TRANSFORM;
  const operation = profileOperation(transform.operation);
  const focalPoint = normalizeFocalPoint(slice.focalPoint);
  const out: Record<string, unknown> = { operation };
  // Fit ignores the focal point; Fill omits the center default.
  if (operation !== "fit" && (focalPoint.x !== 0.5 || focalPoint.y !== 0.5)) {
    out.focalPoint = focalPoint;
  }
  if (slice.mirror) out.mirror = true;
  if (operation === "fit" && transform.extendBackground && transform.extendBackground !== "auto") {
    out.extendBackground = transform.extendBackground;
    if (transform.extendBackground === "custom" && transform.extendBackgroundColor) {
      out.extendBackgroundColor = transform.extendBackgroundColor;
    }
  }
  return out;
}

function persistedIdentity(asset: SavedBynderAsset | MobileViewportSettings): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (asset.id) out.id = asset.id;
  if (asset.name) out.name = asset.name;
  if (asset.type) out.type = asset.type;
  if (asset.source === "url") out.source = "url";
  if (asset.transformBaseUrl) out.transformBaseUrl = asset.transformBaseUrl;
  if (asset.webImage?.url) out.webImage = { url: asset.webImage.url };
  if ("url" in asset && typeof asset.url === "string" && asset.url) out.url = asset.url;
  // Videos do not store alt text (no meaningful image-style alt for embeds / playback).
  if (!isVideoAsset(asset) && typeof asset.alt === "string") out.alt = asset.alt;
  if (asset.origWidth) out.origWidth = asset.origWidth;
  if (asset.origHeight) out.origHeight = asset.origHeight;
  return out;
}

function persistedAsset(asset: SavedBynderAsset): Record<string, unknown> {
  if (isDocumentAsset(asset)) return { ...asDocumentAsset(asset) };
  const image = !isVideoAsset(asset);
  const manual = isManualUrlAsset(asset);
  const out = persistedIdentity(asset);
  if (image && !manual) Object.assign(out, persistedCrop(asset));
  if (asset.mobile) {
    const mobileVideo = !image ? cleanVideoPlayback(asset.mobile.video) : undefined;
    const mobile = {
      ...(image && !manual ? persistedCrop(asset.mobile) : {}),
      ...(asset.mobile.id ? persistedIdentity(asset.mobile) : {}),
      ...(mobileVideo ? { video: mobileVideo } : {}),
    };
    if (Object.keys(mobile).length) out.mobile = mobile;
  }
  if (asset.differentMobileAsset) out.differentMobileAsset = true;
  if (asset.video) out.video = asset.video;
  if (asset.additional) out.additional = asset.additional;
  return out;
}

/**
 * Entry JSON. The profile name and its resolved snapshot are one object.
 * No `id` means the original aspect ratio (`desktop` and `mobile` are omitted).
 * `id: "custom"` is an author-dragged ratio, stored as `settings.desktop` and `settings.mobile`.
 */
export function persistedPayload(settings: BynderImageSettings): Record<string, unknown> {
  if (!settings.assets?.length) return { v: 2 };
  const snapshot = settings.profileSettings ?? originalProfileSettings();
  return {
    v: 2,
    profile: {
      ...(settings.profile ? { id: settings.profile } : {}),
      settings: snapshot,
    },
    assets: settings.assets.map(persistedAsset),
  };
}

function withProfileSizes(asset: SavedBynderAsset, profile: ProfileSettings): SavedBynderAsset {
  if (isDocumentAsset(asset) || isManualUrlAsset(asset)) return asset;
  const next: SavedBynderAsset = {
    ...asset,
    transform: applyProfileTransform(asset.transform ?? DEFAULT_TRANSFORM, profile, "desktop", true, asset),
  };
  if (asset.mobile) {
    next.mobile = {
      ...asset.mobile,
      transform: applyProfileTransform(
        asset.mobile.transform ?? DEFAULT_TRANSFORM,
        profile,
        "mobile",
        true,
        viewportAssetSize(asset, "mobile")
      ),
    };
  }
  return next;
}

export function buildSettingsPayload(
  settings: BynderImageSettings,
  extras?: Partial<Pick<BynderImageSettings, "activeAssetId" | "activeViewport" | "profile" | "profileSettings">> & {
    assets?: unknown[];
    omitWebImage?: boolean;
    omitName?: boolean;
    authorFields?: readonly AuthorFieldSpec[];
  }
): BynderImageSettings {
  const pick = <K extends "activeAssetId" | "activeViewport">(
    key: K,
    fallback: BynderImageSettings[K]
  ) => (extras && Object.prototype.hasOwnProperty.call(extras, key) ? extras[key] : fallback);

  const profile = extras && Object.prototype.hasOwnProperty.call(extras, "profile") ? extras.profile : settings.profile;
  const profileSettings = extras?.profileSettings ?? settings.profileSettings ?? originalProfileSettings();
  const additionalProperties = extras?.authorFields?.map((field) => field.property);
  const activeAssetId = pick("activeAssetId", settings.activeAssetId) || undefined;
  const activeViewport = pick("activeViewport", settings.activeViewport) === "mobile" ? "mobile" : undefined;
  const incoming = extras && Object.prototype.hasOwnProperty.call(extras, "assets") ? extras.assets : settings.assets;
  const slimIdentity = Array.isArray(incoming) && incoming.length
    ? slimPersistedAssets(incoming, {
        omitWebImage: extras?.omitWebImage,
        omitName: extras?.omitName,
        additionalProperties,
      })
    : undefined;
  const merged = mergeIdentityAndCrops(slimIdentity, incoming, additionalProperties);
  const stashed = stashActiveCrop(
    {
      ...settings,
      assets: merged,
      activeAssetId,
      activeViewport,
    },
    activeAssetId
  );
  const cleaned = cleanAssets(stashed.assets)?.map((asset) => withProfileSizes(asset, profileSettings));
  const assets = extras?.authorFields?.length
    ? applyAuthorFieldsToAssets(cleaned, extras.authorFields ?? [])
    : cleaned;
  const focused = savedAssetById({ assets }, activeAssetId);
  const live = focused
    ? liveFromAsset(focused, activeViewport === "mobile" ? "mobile" : "desktop")
    : {
        focalPoint: settings.focalPoint,
        transform: settings.transform,
        ...(settings.mirror ? { mirror: true as const } : {}),
        alt: settings.alt,
      };

  const next: BynderImageSettings = {
    v: 2,
    profile,
    profileSettings,
    assets,
    activeAssetId: focused?.id,
    activeViewport,
    focalPoint: live.focalPoint,
    ...(live.mirror ? { mirror: true as const } : {}),
    transform: applyProfileTransform(
      live.transform,
      profileSettings,
      activeViewport ?? "desktop",
      true,
      viewportAssetSize(focused, activeViewport ?? "desktop")
    ),
    alt: live.alt,
  };

  if (!next.profile) delete next.profile;
  if (!next.assets?.length) delete next.assets;
  if (!next.activeAssetId) delete next.activeAssetId;
  if (!next.activeViewport) delete next.activeViewport;
  if (next.alt == null) delete next.alt;
  if (!next.mirror) delete next.mirror;

  return next;
}

/** Drops Bynder metadata that is not part of the saved asset. */
function withoutDamMetadata(asset: SavedBynderAsset): SavedBynderAsset {
  const next = { ...asset } as SavedBynderAsset & Record<string, unknown>;
  delete next.description;
  delete next.originalUrl;
  delete next.publishedAt;
  delete next.updatedAt;
  delete next.tags;
  delete next.fileType;
  delete next.fileSize;
  delete next.width;
  delete next.height;
  return next;
}

function mergeIdentityAndCrops(
  slim: unknown[] | undefined,
  previous: SavedBynderAsset[] | unknown[] | undefined,
  additionalProperties?: readonly string[]
): SavedBynderAsset[] | undefined {
  if (!slim?.length) return undefined;
  const previousSaved = asSavedAssets(previous, additionalProperties) ?? [];
  const byId = new Map(previousSaved.map((asset) => [asset.id, asset]));
  const next: SavedBynderAsset[] = [];
  for (const raw of slim) {
    const identity = asSavedAsset(raw, additionalProperties);
    if (!identity) continue;
    const existing = byId.get(identity.id);
    if (isDocumentAsset(identity) || isDocumentAsset(existing)) {
      next.push(
        asDocumentAsset({
          ...identity,
          name: identity.name ?? existing?.name,
          url: identity.url ?? existing?.url,
          downloadUrl: identity.downloadUrl ?? existing?.downloadUrl,
          thumbnail: identity.thumbnail ?? existing?.thumbnail,
          additional: identity.additional ?? existing?.additional,
        })
      );
      continue;
    }
    next.push(
      withoutDamMetadata(
        existing
          ? {
              ...existing,
              id: identity.id,
              name: identity.name ?? existing.name,
              type: identity.type ?? existing.type,
              transformBaseUrl: identity.transformBaseUrl ?? existing.transformBaseUrl,
              webImage: identity.webImage ?? existing.webImage,
              origWidth: existing.origWidth ?? identity.origWidth,
              origHeight: existing.origHeight ?? identity.origHeight,
              alt: existing.alt ?? identity.alt,
              additional: existing.additional ?? identity.additional,
            }
          : identity
      )
    );
  }
  return next.length ? next : undefined;
}

function asDocumentAsset(asset: SavedBynderAsset): SavedBynderAsset {
  const manual = isManualUrlAsset(asset);
  const rawUrl = asset.url || (asset.downloadUrl ? stripBynderDownloadParam(asset.downloadUrl) : undefined);
  const next: SavedBynderAsset = {
    id: asset.id,
    type: "DOCUMENT",
    ...(manual ? { source: "url" as const } : {}),
  };
  if (asset.name) next.name = asset.name;
  if (rawUrl) {
    if (manual) {
      next.url = rawUrl;
      if (asset.thumbnail) next.thumbnail = asset.thumbnail;
    } else {
      const view = stripBynderDownloadParam(rawUrl);
      next.url = view;
      next.downloadUrl = withBynderDownloadParam(view);
      const thumb = asset.thumbnail || documentThumbnailUrl({ url: view, name: asset.name });
      if (thumb) next.thumbnail = thumb;
    }
  }
  if (manual && typeof asset.alt === "string") next.alt = asset.alt;
  if (manual && asset.mobile) next.mobile = asset.mobile;
  if (manual && asset.differentMobileAsset) next.differentMobileAsset = true;
  if (asset.additional) next.additional = asset.additional;
  return next;
}

/** `webImage` is dropped when the file has a transform URL. Document links stay on documents. */
function cleanAssets(assets: SavedBynderAsset[] | undefined): SavedBynderAsset[] | undefined {
  if (!assets?.length) return undefined;
  return assets.map((asset) => {
    if (isDocumentAsset(asset)) return asDocumentAsset(asset);
    const datOn = Boolean(asset.transformBaseUrl);
    const next: SavedBynderAsset = { ...asset };
    delete next.url;
    delete next.downloadUrl;
    if (datOn) delete next.webImage;
    if (next.mobile?.transformBaseUrl) {
      const { webImage: _mobileWebImage, ...mobileRest } = next.mobile;
      next.mobile = mobileRest;
    }
    if (!next.origWidth) delete next.origWidth;
    if (!next.origHeight) delete next.origHeight;
    return stripMatchingMobile(next) as SavedBynderAsset;
  });
}

export function stashActiveCrop(settings: BynderImageSettings, assetId?: string): BynderImageSettings {
  if (!assetId || !settings.assets?.length) return settings;
  const live: ViewportCropSettings = {
    focalPoint: { ...settings.focalPoint },
    transform: { ...settings.transform },
    ...(settings.mirror ? { mirror: true } : {}),
  };
  const viewport = resolveActiveViewport(settings);
  const assets = settings.assets.map((asset) => {
    if (asset.id !== assetId) return asset;
    const existing = asset;
    const desktop: ViewportCropSettings =
      viewport === "mobile"
        ? {
            focalPoint: existing.focalPoint,
            transform: existing.transform,
            ...(existing.mirror ? { mirror: true } : {}),
          }
        : live;
    const mobileIdentity = existing.mobile?.id
      ? {
          id: existing.mobile.id,
          name: existing.mobile.name,
          type: existing.mobile.type,
          transformBaseUrl: existing.mobile.transformBaseUrl,
          webImage: existing.mobile.webImage,
          url: existing.mobile.url,
          ...(existing.mobile.source === "url" ? { source: "url" as const } : {}),
          origWidth: existing.mobile.origWidth,
          origHeight: existing.mobile.origHeight,
        }
      : {};
    const mobileVideo = cleanVideoPlayback(existing.mobile?.video);
    const mobileLive: MobileViewportSettings = {
      ...(isManualUrlAsset(existing) ? {} : live),
      ...mobileIdentity,
      ...(mobileVideo ? { video: mobileVideo } : {}),
    };
    const linkedToDesktop = { ...existing, ...desktop };
    delete linkedToDesktop.mobile;
    const withLive: SavedBynderAsset =
      viewport === "mobile"
        ? existing.differentMobileAsset || existing.mobile?.id || !viewportCropsEqual(live, desktop)
          ? { ...existing, ...desktop, mobile: mobileLive }
          : linkedToDesktop
        : { ...existing, ...live, mobile: existing.mobile };
    // Spreading live/desktop onto existing does not remove a prior `mirror: true`.
    // Clear it when the crop being written is unmirrored (toggle off).
    if (viewport === "desktop") {
      if (!live.mirror) delete withLive.mirror;
    } else if (withLive.mobile && !live.mirror) {
      delete withLive.mobile.mirror;
    }
    const separateMobile = Boolean(existing.differentMobileAsset || existing.mobile?.id);
    if (viewport === "mobile" && separateMobile) {
      withLive.alt = existing.alt;
      if (withLive.mobile && typeof settings.alt === "string") withLive.mobile = { ...withLive.mobile, alt: settings.alt };
    } else {
      withLive.alt = typeof settings.alt === "string" ? settings.alt : existing.alt;
    }
    return stripMatchingMobile(withLive);
  });
  return { ...settings, assets };
}
