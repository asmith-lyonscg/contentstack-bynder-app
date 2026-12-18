import { resolveCompactViewConfig as resolveCompactViewOptions } from "./compactOptions";
import type {
  AdditionalFieldDefinition,
  AdditionalFieldEnumOption,
  AssetCropSettings,
  CompactViewConfig,
  CropFieldConfig,
  DatOperation,
  ExtendBackgroundMode,
  FocalPoint,
  ImageEditorDefaults,
  OriginalAssetSize,
  ParsedBynderAsset,
  ProfileDriver,
  ProfileSettings,
  SavedBynderAsset,
  TransformSettings,
  VideoPlayback,
  ViewportKind,
} from "./types";
import { DEFAULT_FOCAL_POINT, DEFAULT_MAX_DIMENSION, DEFAULT_TRANSFORM } from "./types";
import { isDocumentAsset, parseBynderAsset } from "./bynder/parseAsset";
import { clamp01, normalizeFocalPoint } from "./bynder/composeDatUrl";
import {
  applyProfileTransform,
  originalProfileSettings,
  profileOperation,
  profileSettingsFrom,
  resolveMaxDimension,
  resolveProfiles,
  viewportAssetSize,
} from "./profiles";
import { stripMatchingMobile } from "./viewportCrop";

export { parseDatFormat } from "./profiles";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string" && value.trim()) {
    try {
      return asRecord(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return asRecord(value);
}

/**
 * Contentstack may give the Config Parameter as a JSON string, or nest it on
 * the field schema (`config` / `field_metadata.config`) instead of at the root.
 */
export function normalizeFieldConfig(raw: unknown): Record<string, unknown> | undefined {
  const record = parseJsonObject(raw);
  if (!record) return undefined;

  const inner =
    parseJsonObject(record.config) ??
    parseJsonObject(asRecord(record.field_metadata)?.config) ??
    parseJsonObject(record.fieldConfig);

  const looksLikeSchema = Boolean(
    record.data_type || record.extension_uid || (record.uid && record.field_metadata)
  );
  if (inner && looksLikeSchema) return inner;
  if (!inner) return record;
  return {
    ...inner,
    ...record,
    advanced: asRecord(record.advanced) ?? asRecord(inner.advanced),
    custom_settings: asRecord(record.custom_settings) ?? asRecord(inner.custom_settings),
  };
}

export function readFieldConfig(customField: unknown): Record<string, unknown> | undefined {
  if (!customField || typeof customField !== "object") return undefined;
  const location = customField as Record<string, unknown>;
  const field = location.field as Record<string, unknown> | undefined;
  const schema = field?.schema as Record<string, unknown> | undefined;
  const metadata = asRecord(schema?.field_metadata) ?? asRecord(field?.field_metadata);
  const parts = [
    schema?.config,
    metadata?.config,
    field?.config,
    location.fieldConfig,
  ]
    .map(normalizeFieldConfig)
    .filter((part): part is Record<string, unknown> => Boolean(part));
  if (!parts.length) return undefined;
  return Object.assign({}, ...parts);
}

function pickUid(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  if (typeof record.bynderFieldUid === "string" && record.bynderFieldUid.trim()) {
    return record.bynderFieldUid.trim();
  }
  const custom = asRecord(record.custom_settings);
  if (custom && typeof custom.bynderFieldUid === "string" && custom.bynderFieldUid.trim()) {
    return custom.bynderFieldUid.trim();
  }
  return undefined;
}

function pickBool(value: unknown, key: string): boolean | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  const direct = coerceBool(record[key]);
  if (direct !== undefined) return direct;
  const custom = asRecord(record.custom_settings);
  if (custom) return coerceBool(custom[key]);
  return undefined;
}

function coerceBool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1" || value === 1) return true;
  if (value === "false" || value === "0" || value === 0) return false;
  return undefined;
}

function pickString(value: unknown, key: string): string | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  const direct = record[key];
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  const custom = asRecord(record.custom_settings);
  if (custom && typeof custom[key] === "string" && custom[key].trim()) {
    return (custom[key] as string).trim();
  }
  return undefined;
}

export function resolveBynderFieldUid(fieldConfig: unknown, appConfig: unknown): string | undefined {
  return pickUid(fieldConfig) ?? pickUid(appConfig);
}

export function normalizeBynderPortalUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
}

export function resolveBynderPortalUrl(fieldConfig: unknown, appConfig: unknown): string | undefined {
  return (
    normalizeBynderPortalUrl(pickString(fieldConfig, "bynderPortalUrl")) ??
    normalizeBynderPortalUrl(pickString(appConfig, "bynderPortalUrl"))
  );
}

export function resolveCompactViewConfig(fieldConfig: unknown, appConfig: unknown): CompactViewConfig {
  return {
    ...resolveCompactViewOptions(fieldConfig, appConfig),
    portalUrl: resolveBynderPortalUrl(fieldConfig, appConfig),
  };
}

function asExtendBackgroundMode(value: unknown): ExtendBackgroundMode | undefined {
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
  return undefined;
}

function asDefaultHex(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  const hex = raw.startsWith("#") ? raw.slice(0, 7) : `#${raw.slice(0, 6)}`;
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : undefined;
}

function asDefaultFocal(value: unknown): FocalPoint | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  if (!("x" in record) && !("y" in record)) return undefined;
  const x = typeof record.x === "number" ? record.x : Number(record.x);
  const y = typeof record.y === "number" ? record.y : Number(record.y);
  if (!Number.isFinite(x) && !Number.isFinite(y)) return undefined;
  return normalizeFocalPoint({
    x: Number.isFinite(x) ? clamp01(x) : 0.5,
    y: Number.isFinite(y) ? clamp01(y) : 0.5,
  });
}

/** Nested `defaults` from field or App Config (object, JSON string, or under `custom_settings`). */
function readDefaultsBag(config: unknown): Record<string, unknown> | null {
  const record = asRecord(config);
  if (!record) return null;
  return (
    parseJsonObject(record.defaults) ??
    parseJsonObject(asRecord(record.custom_settings)?.defaults) ??
    null
  );
}

function rawDefaultsOperation(fieldConfig: unknown, appConfig: unknown): string | undefined {
  const field = readDefaultsBag(fieldConfig);
  const app = readDefaultsBag(appConfig);
  if (typeof field?.operation === "string") return field.operation;
  if (typeof app?.operation === "string") return app.operation;
  return undefined;
}

/**
 * New-image editor defaults from nested `defaults` on field or App Config.
 * Field `defaults` keys win over App Config. Fit / letterbox only when `allowFit`.
 */
export function resolveImageEditorDefaults(
  fieldConfig: unknown,
  appConfig: unknown,
  allowFit: boolean
): ImageEditorDefaults {
  const field = readDefaultsBag(fieldConfig);
  const app = readDefaultsBag(appConfig);
  const pick = <T,>(read: (bag: Record<string, unknown> | null) => T | undefined): T | undefined =>
    read(field) ?? read(app);

  const rawOperation = pick((bag) => (typeof bag?.operation === "string" ? bag.operation : undefined));
  const operation: DatOperation = profileOperation(rawOperation, allowFit);
  const mirror = pick((bag) => pickBool(bag, "mirror")) ?? false;
  const focalPoint = pick((bag) => asDefaultFocal(bag?.focalPoint)) ?? { ...DEFAULT_FOCAL_POINT };

  if (operation !== "fit") {
    return { operation, mirror, focalPoint };
  }

  const extendBackground = pick((bag) => asExtendBackgroundMode(bag?.extendBackground)) ?? "auto";
  return {
    operation,
    extendBackground,
    ...(extendBackground === "custom"
      ? { extendBackgroundColor: pick((bag) => asDefaultHex(bag?.extendBackgroundColor)) ?? "#808080" }
      : {}),
    mirror,
    focalPoint,
  };
}

export function resolveCropConfig(fieldConfig: unknown, appConfig: unknown): CropFieldConfig {
  const desktopMobileMode =
    pickBool(fieldConfig, "desktopMobileMode") ?? pickBool(appConfig, "desktopMobileMode") ?? true;
  const { profiles, allowed, defaultProfile, allowOriginal, profileLocked, profileDriver, fieldProfileErrors } =
    resolveProfiles(fieldConfig, appConfig);
  const maxDimension = resolveMaxDimension(appConfig);
  // `defaults.operation: "fit"` turns Fit on so a Fit default is not silently coerced to Fill.
  const allowFit =
    pickBool(fieldConfig, "allowFit") ??
    pickBool(appConfig, "allowFit") ??
    rawDefaultsOperation(fieldConfig, appConfig) === "fit";
  return {
    profiles,
    allowedProfiles: allowed,
    defaultProfile,
    allowOriginal,
    profileLocked,
    ...(profileDriver ? { profileDriver } : {}),
    maxDimension,
    profile: defaultProfile,
    active: defaultProfile
      ? profileSettingsFrom(profiles[defaultProfile], maxDimension)
      : originalProfileSettings(maxDimension),
    allowCustomAspect: pickBool(fieldConfig, "allowCustomAspect") ?? false,
    allowFit,
    defaults: resolveImageEditorDefaults(fieldConfig, appConfig, allowFit),
    fieldProfileErrors,
    desktopMobileMode,
  };
}

/** Normalize a watched entry field value (string, number, or multi-select array's first item). */
export function normalizeDriverValue(rawValue: unknown): string | undefined {
  const item = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  if (typeof item === "string") {
    const trimmed = item.trim();
    return trimmed || undefined;
  }
  if (typeof item === "number" && Number.isFinite(item)) return String(item);
  return undefined;
}

/**
 * Resolve the profile name for a watched field value via `mapValToProfile`.
 * Unmapped or empty values fall back to `defaultProfile` (or `undefined` for Original aspect ratio).
 */
export function resolveDrivenProfile(
  driver: ProfileDriver,
  rawValue: unknown,
  crop: Pick<CropFieldConfig, "allowedProfiles" | "defaultProfile">
): string | undefined {
  const key = normalizeDriverValue(rawValue);
  if (key !== undefined && Object.prototype.hasOwnProperty.call(driver.mapValToProfile, key)) {
    const mapped = driver.mapValToProfile[key];
    if (mapped && crop.allowedProfiles.includes(mapped)) return mapped;
  }
  return crop.defaultProfile;
}

/**
 * Profile the dropdown is locked to: only when `lockProfile` is set and the watched value maps to
 * an allowed profile. Unmapped values stay editable.
 */
export function lockedDrivenProfile(
  driver: ProfileDriver | undefined,
  rawValue: unknown,
  crop: Pick<CropFieldConfig, "allowedProfiles">
): string | undefined {
  if (!driver?.lockProfile) return undefined;
  const key = normalizeDriverValue(rawValue);
  if (key === undefined || !Object.prototype.hasOwnProperty.call(driver.mapValToProfile, key)) return undefined;
  const mapped = driver.mapValToProfile[key];
  return mapped && crop.allowedProfiles.includes(mapped) ? mapped : undefined;
}

/**
 * Point the config at the entry's profile. Undefined means the original aspect ratio. A name App
 * Config no longer defines keeps `snapshot` (the entry's saved `profileSettings`) so existing crops
 * keep their size.
 */
export function withActiveProfile(
  crop: CropFieldConfig,
  name: string | undefined,
  snapshot?: ProfileSettings
): CropFieldConfig {
  const maxDimension = crop.maxDimension ?? DEFAULT_MAX_DIMENSION;
  if (!name) return { ...crop, profile: undefined, active: originalProfileSettings(maxDimension) };
  const defined = crop.profiles[name];
  if (defined) return { ...crop, profile: name, active: profileSettingsFrom(defined, maxDimension) };
  if (snapshot) {
    const active = { ...snapshot };
    if (maxDimension === DEFAULT_MAX_DIMENSION) delete active.maxDimension;
    else active.maxDimension = maxDimension;
    return { ...crop, profile: name, active };
  }
  return crop;
}

/**
 * The profile sets aspect, format, and quality. `size` is the original file, used when the profile
 * has no aspect ratio.
 */
export function applyCropConfig(
  transform: TransformSettings,
  crop: CropFieldConfig,
  viewport: ViewportKind = "desktop",
  size?: OriginalAssetSize
): TransformSettings {
  return applyProfileTransform(
    transform,
    crop.active,
    viewport,
    crop.desktopMobileMode !== false,
    size,
    crop.allowFit
  );
}

/** New asset: focal / Fill|Fit / letterbox / mirror from `defaults`. Mobile follows desktop until edited. */
export function seedAssetCrop(crop: CropFieldConfig, size?: OriginalAssetSize): AssetCropSettings {
  const defaults = crop.defaults;
  const base: TransformSettings = {
    ...DEFAULT_TRANSFORM,
    operation: defaults.operation,
    ...(defaults.operation === "fit"
      ? {
          extendBackground: defaults.extendBackground ?? "auto",
          ...(defaults.extendBackground === "custom" && defaults.extendBackgroundColor
            ? { extendBackgroundColor: defaults.extendBackgroundColor }
            : {}),
        }
      : {}),
  };
  const seeded: AssetCropSettings = {
    focalPoint: { ...defaults.focalPoint },
    transform: applyCropConfig(base, crop, "desktop", size),
  };
  if (defaults.mirror) seeded.mirror = true;
  return seeded;
}

export function applyCropConfigToAssetCrop<T extends AssetCropSettings & OriginalAssetSize & { id?: string }>(
  assetCrop: T,
  crop: CropFieldConfig
): T {
  if (isDocumentAsset(assetCrop as unknown as SavedBynderAsset)) return assetCrop;
  const next: T = {
    ...assetCrop,
    transform: applyCropConfig(assetCrop.transform ?? DEFAULT_TRANSFORM, crop, "desktop", assetCrop),
  };
  if (crop.desktopMobileMode === false) {
    const { mobile: _mobile, differentMobileAsset: _flag, ...desktop } = next;
    return desktop as T;
  }
  if (assetCrop.mobile) {
    next.mobile = {
      ...assetCrop.mobile,
      transform: applyCropConfig(
        assetCrop.mobile.transform ?? DEFAULT_TRANSFORM,
        crop,
        "mobile",
        viewportAssetSize(assetCrop, "mobile")
      ),
    };
  }
  return stripMatchingMobile(next);
}

export function applyCropConfigToAssets(
  assets: SavedBynderAsset[] | undefined,
  crop: CropFieldConfig
): SavedBynderAsset[] | undefined {
  if (!assets?.length) return undefined;
  return assets.map((asset) => (isDocumentAsset(asset) ? asset : applyCropConfigToAssetCrop(asset, crop)));
}

export function readValueAtUid(data: unknown, uid: string): unknown {
  if (!data || !uid) return undefined;
  const parts = uid.split(".").filter(Boolean);
  let current: unknown = data;
  for (const part of parts) {
    const record = asRecord(current);
    if (!record || !Object.prototype.hasOwnProperty.call(record, part)) return undefined;
    current = record[part];
  }
  return current;
}

export function hasOwnPath(data: unknown, uid: string): boolean {
  if (!data || !uid) return false;
  const parts = uid.split(".").filter(Boolean);
  let current: unknown = data;
  for (const part of parts) {
    const record = asRecord(current);
    if (!record || !Object.prototype.hasOwnProperty.call(record, part)) return false;
    current = record[part];
  }
  return true;
}

export function liveSiblingRaw(uid: string, liveEntry: unknown): { present: boolean; value: unknown } {
  if (liveEntry == null || !uid) return { present: false, value: undefined };
  if (hasOwnPath(liveEntry, uid)) return { present: true, value: readValueAtUid(liveEntry, uid) };
  const lastSegment = uid.split(".").pop();
  if (lastSegment && lastSegment !== uid && hasOwnPath(liveEntry, lastSegment)) {
    return { present: true, value: readValueAtUid(liveEntry, lastSegment) };
  }
  return { present: false, value: undefined };
}

/**
 * Sibling Bynder JSON is often missing/empty on entry.onChange when THIS
 * custom field saves. Those empties must never unmount an existing preview.
 * Real removes are delivered as $extensionFieldChange / field.onChange.
 */
export type SiblingAssetResult =
  | { type: "apply"; asset: ParsedBynderAsset }
  | { type: "keep" }
  | { type: "clear" };

export function resolveSiblingAsset(options: {
  uid: string;
  liveEntry?: unknown;
  fieldData?: unknown;
  fieldEventData?: unknown;
  writingSelf?: boolean;
  current?: ParsedBynderAsset | null;
}): SiblingAssetResult {
  const { uid, liveEntry, fieldData, fieldEventData, writingSelf, current = null } = options;

  if (fieldEventData !== undefined) {
    if (writingSelf) {
      const parsed = parseBynderAsset(fieldEventData) ?? parseBynderAsset(fieldData);
      if (parsed) return { type: "apply", asset: parsed };
      return current ? { type: "keep" } : { type: "clear" };
    }
    const parsed = parseBynderAsset(fieldEventData);
    return parsed ? { type: "apply", asset: parsed } : { type: "clear" };
  }

  const fromField = parseBynderAsset(fieldData);
  const live = liveSiblingRaw(uid, liveEntry);
  const liveParsed = live.present ? parseBynderAsset(live.value) : null;
  const parsed = liveParsed ?? fromField;

  if (parsed) return { type: "apply", asset: parsed };
  return current ? { type: "keep" } : { type: "clear" };
}

export function readSiblingFieldData(entry: { getField?: (uid: string) => { getData: () => unknown } } | null | undefined, uid: string): unknown {
  if (!entry?.getField || !uid) return undefined;

  const tryUid = (fieldUid: string): unknown => {
    try {
      return entry.getField?.(fieldUid)?.getData();
    } catch {
      return undefined;
    }
  };

  const direct = tryUid(uid);
  if (direct !== undefined) return direct;

  const lastSegment = uid.split(".").pop();
  if (lastSegment && lastSegment !== uid) {
    return tryUid(lastSegment);
  }
  return undefined;
}

const ADDITIONAL_PROPERTY = /^[A-Za-z][A-Za-z0-9_]*$/;
const RESERVED_ADDITIONAL_PROPERTIES = new Set([
  "id",
  "name",
  "type",
  "alt",
  "video",
  "additional",
  "transform",
  "focalPoint",
  "operation",
  "origWidth",
  "origHeight",
  "mobile",
  "dat",
  "webImage",
  "transformBaseUrl",
  "differentMobileAsset",
  "description",
  "originalUrl",
  "publishedAt",
  "updatedAt",
  "tags",
  "fileType",
  "fileSize",
  "width",
  "height",
  "url",
  "downloadUrl",
]);

function pickVideoFlag(
  fieldConfig: unknown,
  appConfig: unknown,
  key: "autoplay" | "muted" | "controls" | "loop",
  flatKey: string,
  fallback: boolean
): boolean {
  const fieldVideo = asRecord(asRecord(fieldConfig)?.video);
  const appVideo = asRecord(asRecord(appConfig)?.video);
  return (
    pickBool(fieldVideo, key) ??
    pickBool(fieldConfig, flatKey) ??
    pickBool(appVideo, key) ??
    pickBool(appConfig, flatKey) ??
    fallback
  );
}

/** Defaults for a newly picked video. Field config wins over App Config. */
export function resolveVideoDefaults(fieldConfig: unknown, appConfig: unknown): VideoPlayback {
  return {
    autoplay: pickVideoFlag(fieldConfig, appConfig, "autoplay", "videoAutoplay", true),
    muted: pickVideoFlag(fieldConfig, appConfig, "muted", "videoMuted", true),
    controls: pickVideoFlag(fieldConfig, appConfig, "controls", "videoControls", true),
    loop: pickVideoFlag(fieldConfig, appConfig, "loop", "videoLoop", false),
  };
}

export interface AdditionalFieldsConfig {
  fields: AdditionalFieldDefinition[];
  /** Set when `additionalFields` is present but not a valid array of additionalField objects. */
  error?: string;
}

function parseEnumOptionValue(
  value: unknown,
  where: string
): { value?: string | number; error?: string; kind?: "string" | "number" } {
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return { error: `${where} must be a non-empty string.` };
    return { value: text, kind: "string" };
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return { value, kind: "number" };
  }
  return { error: `${where} must be a string or number.` };
}

function parseEnumOptions(
  raw: unknown[],
  where: string
): { options?: AdditionalFieldEnumOption[]; error?: string } {
  const options: AdditionalFieldEnumOption[] = [];
  let kind: "string" | "number" | undefined;
  let defaultCount = 0;
  const seen = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const optWhere = `${where}.options[${i}]`;
    let value: string | number | undefined;
    let label: string | undefined;
    let isDefault = false;
    let itemKind: "string" | "number" | undefined;

    if (typeof item === "string" || (typeof item === "number" && Number.isFinite(item))) {
      const parsed = parseEnumOptionValue(item, optWhere);
      if (parsed.error || parsed.value === undefined) return { error: parsed.error };
      value = parsed.value;
      label = String(parsed.value);
      itemKind = parsed.kind;
    } else {
      const record = asRecord(item);
      if (!record) {
        return {
          error: `${optWhere} must be a string, number, or { value, label, isDefault? } object.`,
        };
      }
      const parsed = parseEnumOptionValue(record.value, `${optWhere}.value`);
      if (parsed.error || parsed.value === undefined) return { error: parsed.error };
      value = parsed.value;
      itemKind = parsed.kind;
      const rawLabel = typeof record.label === "string" ? record.label.trim() : "";
      label = rawLabel || String(value);
      if (record.isDefault === true) isDefault = true;
      else if (record.isDefault != null && record.isDefault !== false) {
        return { error: `${optWhere}.isDefault must be a boolean when set.` };
      }
    }

    if (kind && itemKind && kind !== itemKind) {
      return { error: `${where}.options values must be all strings or all numbers, not mixed.` };
    }
    kind = itemKind;
    const key = String(value);
    if (seen.has(key)) continue;
    seen.add(key);
    if (isDefault) defaultCount += 1;
    if (defaultCount > 1) {
      return { error: `${where}.options may set isDefault on only one option.` };
    }
    options.push({ value: value!, label: label!, ...(isDefault ? { isDefault: true as const } : {}) });
  }

  if (!options.length) {
    return { error: `${where}.options must be a non-empty array of strings, numbers, or option objects.` };
  }
  return { options };
}

function additionalFieldsRecord(config: unknown): Record<string, unknown> | undefined {
  const record = asRecord(config);
  if (!record) return undefined;
  if ("additionalFields" in record || "additionalField" in record) return record;
  const custom = asRecord(record.custom_settings);
  if (custom && ("additionalFields" in custom || "additionalField" in custom)) return custom;
  return undefined;
}

function readAdditionalFields(config: unknown): AdditionalFieldsConfig | undefined {
  const record = additionalFieldsRecord(config);
  if (!record) return undefined;
  if ("additionalField" in record) {
    return {
      fields: [],
      error:
        'Use "additionalFields", an array of additionalField objects. Each item needs "property", "type", and "label".',
    };
  }
  const raw = record.additionalFields;
  if (!Array.isArray(raw)) {
    return { fields: [], error: '"additionalFields" must be an array of additionalField objects.' };
  }

  const errors: string[] = [];
  const seen = new Set<string>();
  const fields: AdditionalFieldDefinition[] = [];
  raw.forEach((item, index) => {
    const where = `additionalFields[${index}]`;
    const entry = asRecord(item);
    if (!entry) {
      errors.push(`${where} must be an object with "property", "type", and "label".`);
      return;
    }
    const property = typeof entry.property === "string" ? entry.property.trim() : "";
    if (!property) errors.push(`${where}.property must be a non-empty string.`);
    else if (!ADDITIONAL_PROPERTY.test(property)) {
      errors.push(`${where}.property must start with a letter and use only letters, numbers, and underscores.`);
    } else if (RESERVED_ADDITIONAL_PROPERTIES.has(property)) {
      errors.push(`${where}.property "${property}" is reserved.`);
    } else if (seen.has(property)) {
      errors.push(`${where}.property "${property}" is already used.`);
    } else seen.add(property);

    const type = entry.type;
    if (type !== "string" && type !== "number" && type !== "boolean" && type !== "enum") {
      errors.push(`${where}.type must be "string", "number", "boolean", or "enum".`);
    }
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!label) errors.push(`${where}.label must be a non-empty string.`);

    let options: AdditionalFieldEnumOption[] | undefined;
    if (type === "enum") {
      const rawOptions = entry.options;
      if (!Array.isArray(rawOptions) || rawOptions.length === 0) {
        errors.push(
          `${where}.options must be a non-empty array of strings, numbers, or { value, label, isDefault? } objects.`
        );
      } else {
        const parsed = parseEnumOptions(rawOptions, where);
        if (parsed.error) errors.push(parsed.error);
        else options = parsed.options;
      }
    }

    const showInSummary = entry.showInSummary === true;
    const required = entry.required === true;
    const unique = entry.unique === true;
    if (entry.showInSummary != null && entry.showInSummary !== true && entry.showInSummary !== false) {
      errors.push(`${where}.showInSummary must be a boolean when set.`);
    }
    if (entry.required != null && entry.required !== true && entry.required !== false) {
      errors.push(`${where}.required must be a boolean when set.`);
    }
    if (entry.unique != null && entry.unique !== true && entry.unique !== false) {
      errors.push(`${where}.unique must be a boolean when set.`);
    }

    if (
      !errors.length &&
      property &&
      (type === "string" || type === "number" || type === "boolean" || type === "enum")
    ) {
      fields.push({
        property,
        type,
        label,
        ...(type === "enum" && options ? { options } : {}),
        ...(showInSummary ? { showInSummary: true } : {}),
        ...(required ? { required: true } : {}),
        ...(unique ? { unique: true } : {}),
      });
    }
  });

  if (errors.length) return { fields: [], error: errors.join(" ") };
  return { fields };
}

/**
 * Extra author inputs. A field that sets `additionalFields` replaces the App Config list.
 * An invalid list returns `error` and no fields.
 */
export function resolveAdditionalFields(fieldConfig: unknown, appConfig: unknown): AdditionalFieldsConfig {
  return readAdditionalFields(fieldConfig) ?? readAdditionalFields(appConfig) ?? { fields: [] };
}
