export type DatOperation = "fill" | "fit";
export type DatFormat = "webp" | "avif" | "jpg" | "png";
/** Letterbox fill for Fit (`transform:extend`). Always emitted as DAT `background:` (Bynder defaults to white without it). */
export type ExtendBackgroundMode = "auto" | "transparent" | "neutral" | "white" | "custom" | "black";

/** Preset letterbox Neutral. */
export const NEUTRAL_EXTEND_BACKGROUND = "#F2F1EF";

export interface FocalPoint {
  x: number;
  y: number;
}

/**
 * Editor-side transform for one viewport. Fill is the default; Fit (letterbox) is opt-in via field `allowFit`.
 * `width`, `height`, `aspect`, `format`, and `quality` come from the render profile and are not saved per asset.
 */
export interface TransformSettings {
  operation: DatOperation;
  width?: number | null;
  height?: number | null;
  aspect?: string | null;
  /** Fit/extend letterbox color mode. */
  extendBackground?: ExtendBackgroundMode | null;
  /** Hex for `extendBackground: "custom"` (with or without `#`). */
  extendBackgroundColor?: string | null;
  format?: DatFormat | null;
  quality?: number | null;
}

/** App Config `profiles.<key>`. `desktop` and `mobile` are aspect ratios, e.g. `"16:9"`. */
export interface RenderProfile {
  /** Label in the authoring UI. The object key is what the entry saves as `profile.id`. */
  name?: string;
  desktop: string;
  mobile: string;
  quality: number;
  format: DatFormat;
}

/**
 * Snapshot of the resolved profile, saved on the entry so the site needs no App Config.
 * `desktop` and `mobile` are the aspect ratios. Omitted when that viewport uses the file's own pixels.
 */
export interface ProfileSettings {
  desktop?: string;
  mobile?: string;
  quality: number;
  format: DatFormat;
  /**
   * Bynder limit on either side, copied from App Config so delivery can cap requests
   * without App Config. Omitted when it is the default 2000.
   */
  maxDimension?: number;
}

export type CompactSelectionMode = "SingleSelect" | "SingleSelectFile" | "MultiSelect";

export type CompactAssetType = "AUDIO" | "DOCUMENT" | "IMAGE" | "VIDEO" | "ARCHIVE";

export interface CompactTheme {
  colorPrimary?: string;
  colorButtonPrimary?: string;
  colorButtonPrimaryLabel?: string;
  colorButtonPrimaryActive?: string;
  colorButtonPrimaryHover?: string;
  colorButtonPrimaryHoverLabel?: string;
}

export interface CompactAssetFilter {
  predefinedAssetType?: CompactAssetType[];
  collectionId?: string;
  predefinedMetapropertiesOptions?: Record<string, Record<string, string>>;
  searchTerm?: string;
  predefinedTagNames?: string[];
  isLimitedUse?: boolean;
  showToolbar?: boolean;
}

export interface DatPresetSettings {
  options: string[];
  default?: string;
  transformationOptions: Record<string, string>;
}

export interface CompactViewConfig {
  portalUrl?: string;
  language: string;
  mode: CompactSelectionMode;
  assetTypes: CompactAssetType[];
  defaultSearchTerm?: string;
  theme?: CompactTheme;
  hideExternalAccess?: boolean;
  hideLimitedUse?: boolean;
  hideSwitch?: boolean;
  noCache?: boolean;
  selectAllOption?: boolean;
  defaultImageDerivativeName?: string;
  defaultVideoDerivativeName?: string;
  isPersonal?: boolean;
  enableDASH?: boolean;
  embedType?: "script" | "iframe";
  assetFilter?: CompactAssetFilter;
  maxLimit?: number;
  /** Minimum assets required for the field to be valid. `0` / omitted = no minimum. */
  minLimit?: number;
  datPresets?: DatPresetSettings;
}

export type ViewportKind = "desktop" | "mobile";

export interface VideoPlayback {
  autoplay: boolean;
  muted: boolean;
  controls: boolean;
  loop: boolean;
}

export interface ViewportCropSettings {
  /** Omitted on document assets (no crop editor). */
  focalPoint?: FocalPoint;
  /** In memory only. The entry saves `operation` flat on the asset instead. */
  transform?: TransformSettings;
  /**
   * Left-right mirror (Bynder `io=transform:mirror`), a flip across the vertical axis.
   * Omitted when off. Desktop and mobile stay linked until one of them changes.
   */
  mirror?: boolean;
}

/** Original file size from Bynder, saved so the site can lay out without an API call. */
export interface OriginalAssetSize {
  origWidth?: number;
  origHeight?: number;
}

/**
 * Mobile file or crop. When mobile is a different Bynder file, `id`, `name`, `type`,
 * and `transformBaseUrl` / `webImage` sit here in the same shape as the desktop asset.
 * When those are omitted, mobile uses the desktop file. Videos store identity and optional
 * playback (`video`) with no focal point or Fill. Images may also store crop settings.
 */
export interface MobileViewportSettings extends ViewportCropSettings, OriginalAssetSize {
  id?: string;
  name?: string;
  type?: string;
  transformBaseUrl?: string;
  webImage?: { url: string };
  /** Document / PDF view URL when the mobile file is a linked document. */
  url?: string;
  /**
   * `"url"` when this mobile file was entered by hand (migrated / non-Bynder).
   * Omitted for Compact View picks.
   */
  source?: "url";
  /** Alt text for the separate mobile file. Omitted when mobile uses the desktop image. */
  alt?: string;
  /** Playback for a separate mobile video. Omitted when mobile uses the desktop file. */
  video?: VideoPlayback;
}

export interface AssetCropSettings extends ViewportCropSettings {
  /**
   * Present only when mobile has been edited away from desktop.
   * When omitted, mobile follows desktop — do not duplicate the crop.
   */
  mobile?: MobileViewportSettings;
  /** Switch off: mobile is a different Bynder file. Kept even before that file is picked. */
  differentMobileAsset?: boolean;
  /** Author-facing alt text for this asset. Prefills from Bynder, then can be overwritten. */
  alt?: string;
}

/** Entry JSON for one picked asset: identity + crop + composed DAT URL (or document links). */
export interface SavedBynderAsset extends AssetCropSettings, OriginalAssetSize {
  id: string;
  name?: string;
  /** Compact View media type, e.g. IMAGE, VIDEO, or DOCUMENT. Always saved. */
  type?: string;
  /**
   * `"url"` when the author pasted a direct file URL (migrated / non-Bynder media).
   * Omitted for Compact View picks. Manual assets have no DAT crop or render profile.
   */
  source?: "url";
  transformBaseUrl?: string;
  /** Original/web image. Persisted only when the asset has no transform URL. */
  webImage?: { url: string };
  /** Document / PDF: public file URL for viewing (no `download` param). */
  url?: string;
  /**
   * Document / PDF: `url` with Bynder `download=true`. The site chooses a browser link or a download.
   */
  downloadUrl?: string;
  /** Document / PDF: Bynder thumbnail. The site chooses whether to show it. */
  thumbnail?: string;
  /** Web playback flags. Present on video assets. */
  video?: VideoPlayback;
  /**
   * Values for `additionalFields` config entries, keyed by `property`.
   * Nested under `additional` so they do not collide with identity/crop keys.
   */
  additional?: Record<string, string | number | boolean>;
}

export interface BynderImageSettings {
  v: 2;
  /** Render profile name from App Config. Saved as `profile.id`. */
  profile?: string;
  /** Resolved values of `profile` at save time. Saved as `profile.settings`. */
  profileSettings?: ProfileSettings;
  assets?: SavedBynderAsset[];
  /** UI-only: which thumb is focused. Not persisted; reopen has none selected. */
  activeAssetId?: string;
  /** UI-only: Desktop vs Mobile tab. Not persisted. */
  activeViewport?: ViewportKind;
  /** UI-only live editor snapshot for the focused asset + viewport. */
  focalPoint: FocalPoint;
  transform: TransformSettings;
  /** Live mirror for the focused asset and viewport. Saved on the asset as `mirror: true`. */
  mirror?: boolean;
  alt?: string;
}

export interface ParsedBynderAsset {
  id: string;
  databaseId?: string;
  /** Compact View GraphQL `id`. Do not pass this as `selectedAssets` — UCV base64-encodes media UUIDs itself. */
  pickerId?: string;
  name?: string;
  type?: string;
  /** `"url"` for manually entered file URLs. */
  source?: "url";
  transformBaseUrl?: string;
  sourceUrl: string;
  /** Stored document thumbnail, when the payload includes one. */
  thumbnail?: string;
  width?: number;
  height?: number;
  fileSize?: number;
  /** Original file type (jpg, png, webp) when Bynder exposes it. */
  fileType?: string;
  /** Resolved Bynder alt candidate (alt_text → alttext → alt → description). */
  alt?: string;
}

/**
 * Defaults applied when seeding a newly picked image (Compact View / promoted CDN URL).
 * From field or App Config Parameter `defaults`. Does not rewrite existing saved assets.
 */
export interface ImageEditorDefaults {
  operation: DatOperation;
  /** Letterbox color when `operation` is Fit. Omitted / auto is Bynder dominant color. */
  extendBackground?: ExtendBackgroundMode | null;
  /** Hex for `extendBackground: "custom"`. */
  extendBackgroundColor?: string | null;
  mirror: boolean;
  focalPoint: FocalPoint;
}

/** Field Config Parameter `"profile": { listenTo, mapValToProfile }`. */
export interface ProfileDriver {
  listenTo: string;
  mapValToProfile: Record<string, string>;
  /** When true, a mapped variant value disables the Render profile dropdown. */
  lockProfile?: boolean;
}

export interface CropFieldConfig {
  /** Profiles this field can use: App Config, plus any `fieldProfiles` on the field. */
  profiles: Record<string, RenderProfile>;
  /** Profiles authors may pick, in dropdown order. */
  allowedProfiles: string[];
  /** Field `profile` or `defaultProfile`. Undefined means new entries use the original aspect ratio. */
  defaultProfile?: string;
  /** Authors may choose "Original aspect ratio". True unless the field sets `defaultProfile`. */
  allowOriginal: boolean;
  /** Field Config Parameter `"profile"` names one profile. The dropdown stays hidden. */
  profileLocked: boolean;
  /** Field Config Parameter `"profile"` object: watches another top-level entry field. */
  profileDriver?: ProfileDriver;
  /** Bynder limit on either side of a transformed image. Default 2000. */
  maxDimension: number;
  /** Profile the editor is applying right now. Undefined: original aspect ratio. */
  profile?: string;
  /** Resolved profile for the editor. A name App Config no longer defines keeps the entry's saved snapshot. */
  active: ProfileSettings;
  /** Authors may drag a custom aspect ratio. Default false. Field Config Parameter only. */
  allowCustomAspect: boolean;
  /**
   * Authors may choose Fit (letterbox / Bynder extend) instead of Fill.
   * Default false — Fill only. Field or App Config Parameter `allowFit`.
   */
  allowFit: boolean;
  /** New-image editor defaults from `defaults` (operation, letterbox, mirror, focal). */
  defaults: ImageEditorDefaults;
  /** Problems in this field's `fieldProfiles`. Valid profiles are still offered. */
  fieldProfileErrors: string[];
  /** Dual desktop/mobile crops. Default true. Set false for a single crop per asset. */
  desktopMobileMode?: boolean;
}

export interface AppInstallationConfig {
  /** Bynder portal host, e.g. acme.getbynder.com */
  bynderPortalUrl?: string;
  compactLanguage?: string;
  bynderFieldUid?: string;
  /** Dual desktop/mobile crops. Default true. */
  desktopMobileMode?: boolean;
  /** Cap on assets in this field. Default 1. Values above 1 use Compact View MultiSelect. */
  maxNumberOfAssets?: number;
  /** Minimum assets required. Optional; omitted / `0` means no minimum. Capped at `maxNumberOfAssets`. */
  minNumberOfAssets?: number;
  /**
   * Bynder DAT limit on either side of a transformed image. Default 2000.
   * A request above this comes back as the original file.
   */
  maxDimension?: number;
  /** Authors may choose Fit. Default false. */
  allowFit?: boolean;
  /** New-image editor defaults (operation, letterbox, mirror, focal). Field `defaults` keys win. */
  defaults?: Partial<ImageEditorDefaults>;
  /** New-video playback defaults. Field `video` keys win. */
  video?: Partial<VideoPlayback>;
  /** Named render profiles. Without one, assets keep their original aspect ratio. */
  profiles?: Record<string, RenderProfile>;
  /**
   * UID of a Contentstack JSON asset holding shared profiles (same shape as `profiles`).
   * Its profiles merge over the inline `profiles`; matching keys in the asset win.
   */
  profilesAssetUid?: string;
}

export type AdditionalFieldType = "string" | "number" | "boolean" | "enum";

/** One choice for an `enum` additional field. Plain string/number config options normalize to this. */
export interface AdditionalFieldEnumOption {
  value: string | number;
  label: string;
  /** When set, new assets seed this value if none is stored yet. Only one option may set it. */
  isDefault?: boolean;
}

export interface AdditionalFieldDefinition {
  property: string;
  type: AdditionalFieldType;
  label: string;
  /**
   * Choices when `type` is `"enum"`. Values are all strings or all numbers (not mixed).
   * Config may use plain string/number entries or `{ value, label, isDefault? }` objects.
   */
  options?: readonly AdditionalFieldEnumOption[];
  /** Show this value in the asset list row (own column). */
  showInSummary?: boolean;
  /**
   * Author must set a value. Renders above the Desktop/Mobile tabs in the editor.
   * Empty string / missing enum is invalid; boolean `false` counts as set.
   */
  required?: boolean;
  /** Values must be unique across every asset in this field (empty values ignored for uniqueness). */
  unique?: boolean;
}

export const DEFAULT_COMPACT_ASSET_TYPES: CompactAssetType[] = ["IMAGE", "VIDEO"];

export const DEFAULT_FOCAL_POINT: FocalPoint = { x: 0.5, y: 0.5 };

/** Bynder returns the original file when a transform is larger than this on either side. */
export const DEFAULT_MAX_DIMENSION = 2000;
export const DEFAULT_QUALITY = 80;
export const DEFAULT_FORMAT: DatFormat = "webp";

export const DEFAULT_TRANSFORM: TransformSettings = {
  operation: "fill",
  format: DEFAULT_FORMAT,
  quality: DEFAULT_QUALITY,
};
