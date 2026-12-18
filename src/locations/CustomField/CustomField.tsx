import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AssetToolbar, CompactPicker } from "../../components/CompactPicker";
import { bynderMediaUrl } from "../../lib/bynder/assetUi";
import { CropFocalEditor } from "../../components/CropFocalEditor";
import { InfoTooltip } from "../../components/InfoTooltip";
import { TransformForm, transformFormHasFields } from "../../components/TransformForm";
import { useAppConfig, useAppSdk, useProfilesAssetIssues } from "../../common/hooks/useAppSdk";
import { useFieldFrameHeight } from "../../common/hooks/useFieldFrameHeight";
import {
  applyPickerSelection,
  assetFromSettings,
  assetPixelSize,
  normalizeCompactAssets,
  parseBynderAsset,
  parseBynderAssets,
  slimPersistedAssets,
  isVideoAsset,
  isDocumentAsset,
  isImageAsset,
  isManualUrlAsset,
  supportsSeparateMobileAsset,
} from "../../lib/bynder/parseAsset";
import { listThumbForAsset, LIST_THUMB_DESKTOP, LIST_THUMB_MOBILE } from "../../lib/bynder/assetUi";
import { fitPreviewBox, roundCoord } from "../../lib/bynder/composeDatUrl";
import { ImageSpinner } from "../../components/ImageSpinner";
import { ManualUrlDialog, MANUAL_URL_LIMITATIONS, type ManualUrlDialogMode } from "../../components/ManualUrlDialog";
import {
  filterClipboardAssetsByTypes,
  mergePastedAssets,
  parseAssetClipboard,
  readAssetClipboardText,
  serializeAssetClipboard,
  writeAssetClipboardText,
} from "../../lib/fieldClipboard";
import {
  createManualUrlAsset,
  isVideoEmbedUrl,
  manualAspectWarnings,
  manualFileUrl,
  measureImageUrl,
  withManualFileUrl,
  type ManualAssetType,
} from "../../lib/manualUrl";
import {
  fetchOriginalPixelSizes,
  mergeOriginalSizes,
  missingOriginalSizeIds,
  rememberBynderSession,
} from "../../lib/bynder/originalDimensions";
import {
  applyCropConfig,
  applyCropConfigToAssetCrop,
  liveSiblingRaw,
  lockedDrivenProfile,
  normalizeDriverValue,
  readFieldConfig,
  readSiblingFieldData,
  resolveAdditionalFields,
  resolveCompactViewConfig,
  resolveCropConfig,
  resolveDrivenProfile,
  resolveVideoDefaults,
  seedAssetCrop,
  withActiveProfile,
} from "../../lib/fieldConfig";
import { composeBynderImageUrl } from "../../delivery/composeBynderImageUrl";
import { hydrateFieldValue } from "../../lib/hydrate";
import {
  viewportAssetSize,
  CUSTOM_PROFILE_ID,
  customProfileSettings,
  isCustomProfile,
  profileCropsCanMatch,
  profileSelectOptions,
  viewportImageSize,
  withViewportAspect,
} from "../../lib/profiles";
import { resolvePersistPolicy } from "../../lib/persistKeys";
import {
  additionalFieldIssues,
  applyAdditionalValue,
  formatSummaryCells,
  summaryAdditionalFields,
} from "../../lib/additionalFields";
import {
  asSavedAsset,
  asSavedAssets,
  buildSettingsPayload,
  defaultTransform,
  parseSavedSettings,
  persistedPayload,
  stashActiveCrop,
} from "../../lib/settings";
import type {
  AdditionalFieldDefinition,
  AppInstallationConfig,
  BynderImageSettings,
  FocalPoint,
  OriginalAssetSize,
  ParsedBynderAsset,
  SavedBynderAsset,
  VideoPlayback,
  ViewportKind,
} from "../../lib/types";
import {
  cropSliceForAsset,
  resolveActiveViewport,
  savedAssetById,
  viewportCrop,
  viewportCropsEqual,
  withoutDesktopMobile,
  withoutMobileCrop,
} from "../../lib/viewportCrop";
import "./CustomField.css";

function authorValues(asset: SavedBynderAsset | undefined): Record<string, string | number | boolean> | undefined {
  return asset?.additional;
}

function savedMirror(crop: { mirror?: boolean } | null | undefined): true | undefined {
  return crop?.mirror === true ? true : undefined;
}

function percent(value: number): string {
  return String(Math.round(value * 1000) / 10);
}

function assetIdentity(settings: BynderImageSettings): string {
  return (settings.assets ?? []).map((asset) => `${asset.id}:${asset.mobile?.id ?? ""}`).join("|");
}

function AdditionalFields({
  fields,
  values,
  onChange,
  className,
}: {
  fields: AdditionalFieldDefinition[];
  values?: Record<string, string | number | boolean>;
  onChange: (property: string, value: string | number | boolean | undefined) => void;
  className?: string;
}) {
  if (!fields.length) return null;
  return (
    <div className={["additional-fields", className].filter(Boolean).join(" ")}>
      {fields.map((field) => {
        const current = values?.[field.property];
        const label = (
          <>
            {field.label}
            {field.required ? <span className="additional-required" aria-hidden> *</span> : null}
          </>
        );
        if (field.type === "boolean") {
          return (
            <label key={field.property} className="video-option">
              <input
                type="checkbox"
                checked={current === true}
                onChange={(event) => onChange(field.property, event.target.checked)}
              />
              {label}
            </label>
          );
        }
        if (field.type === "enum") {
          const options = field.options ?? [];
          const numberEnum = options.length > 0 && typeof options[0]?.value === "number";
          const selected =
            typeof current === "string" || typeof current === "number" ? String(current) : "";
          const known = options.some((option) => String(option.value) === selected);
          return (
            <label key={field.property} className="field">
              <span>{label}</span>
              <select
                value={selected}
                required={field.required}
                onChange={(event) => {
                  const raw = event.target.value;
                  if (raw === "") {
                    onChange(field.property, undefined);
                    return;
                  }
                  if (numberEnum) {
                    const next = Number(raw);
                    if (Number.isFinite(next)) onChange(field.property, next);
                    return;
                  }
                  onChange(field.property, raw);
                }}
              >
                <option value="">{field.required ? "Select…" : "—"}</option>
                {options.map((option) => (
                  <option key={String(option.value)} value={String(option.value)}>
                    {option.label}
                  </option>
                ))}
                {selected && !known ? (
                  <option value={selected}>{selected}</option>
                ) : null}
              </select>
            </label>
          );
        }
        return (
          <label key={field.property} className="field">
            <span>{label}</span>
            <input
              type={field.type === "number" ? "number" : "text"}
              required={field.required}
              value={field.type === "number" ? (typeof current === "number" ? current : "") : typeof current === "string" ? current : ""}
              onChange={(event) => {
                const raw = event.target.value;
                if (field.type === "number") {
                  if (raw === "") onChange(field.property, undefined);
                  else {
                    const next = Number(raw);
                    if (Number.isFinite(next)) onChange(field.property, next);
                  }
                  return;
                }
                onChange(field.property, raw);
              }}
            />
          </label>
        );
      })}
    </div>
  );
}

function carrySeparateMobile(current: unknown[], next: unknown[]): unknown[] {
  if (current.length !== next.length) return next;
  return next.map((raw, index) => {
    const prev = asSavedAsset(current[index]);
    if (!prev?.mobile?.id || !raw || typeof raw !== "object") return raw;
    const incomingId = asSavedAsset(raw)?.id;
    if (incomingId && incomingId === prev.id) return raw;
    return {
      ...(raw as Record<string, unknown>),
      differentMobileAsset: true,
      mobile: prev.mobile,
    };
  });
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
      <path
        d="M10 13a5 5 0 0 0 7.54.54l1.96-1.96a5 5 0 0 0-7.07-7.07L11.17 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 11a5 5 0 0 0-7.54-.54L4.5 12.42a5 5 0 0 0 7.07 7.07L13 18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function UnlinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
      <path
        d="M10 13a5 5 0 0 0 7.54.54l1.96-1.96a5 5 0 1 0-7.07-7.07"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 11a5 5 0 0 0-7.54-.54L4.5 12.42a5 5 0 0 0 7.07 7.07"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4 4l16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EditorSkeleton({ width, height }: { width: number; height: number }) {
  return (
    <div className="editor-row editor-skeleton" aria-busy="true" aria-label="Loading editor">
      <aside className="editor-fields" aria-hidden>
        <div className="editor-skeleton-card">
          <span className="editor-skeleton-bar is-title" />
          <span className="editor-skeleton-bar" />
          <span className="editor-skeleton-bar" />
          <span className="editor-skeleton-bar is-short" />
        </div>
        <div className="editor-skeleton-card">
          <span className="editor-skeleton-bar is-title" />
          <span className="editor-skeleton-block" />
        </div>
      </aside>
      <section className="editor-preview">
        <div className="editor-skeleton-preview" style={{ width, height }}>
          <ImageSpinner />
        </div>
      </section>
    </div>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? "crop-editor-chevron is-open" : "crop-editor-chevron"}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden
    >
      <path
        d="M6 9l6 6 6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function pruneAssets(settings: BynderImageSettings, ids: string[]): SavedBynderAsset[] | undefined {
  if (!settings.assets?.length) return undefined;
  const keep = new Set(ids);
  const next = settings.assets.filter((asset) => keep.has(asset.id));
  return next.length ? next : undefined;
}

function originalSize(
  saved: SavedBynderAsset,
  raw: unknown,
  additionalInfo?: unknown
): OriginalAssetSize {
  const measured = assetPixelSize(raw, additionalInfo);
  const width = saved.origWidth ?? measured.width;
  const height = saved.origHeight ?? measured.height;
  return {
    ...(width ? { origWidth: Math.round(width) } : {}),
    ...(height ? { origHeight: Math.round(height) } : {}),
  };
}

/** Original size of the file shown in `viewport`, falling back to what Compact View reported. */
function displaySize(
  saved: SavedBynderAsset | undefined,
  parsed: ParsedBynderAsset | null | undefined,
  viewport: ViewportKind
): OriginalAssetSize | undefined {
  const own = viewportAssetSize(saved, viewport);
  if (own?.origWidth && own.origHeight) return own;
  if (viewport === "mobile" && saved?.mobile?.id) return own;
  if (parsed?.width && parsed.height) {
    return {
      origWidth: parsed.width,
      origHeight: parsed.height,
    };
  }
  return own;
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

export interface EditorHost {
  appConfig: AppInstallationConfig;
  fieldConfig?: unknown;
  initialValue: unknown;
  onDraft: (payload: Record<string, unknown>) => void;
  /** The Desktop or Mobile tab the author is editing. */
  onViewport?: (viewport: ViewportKind) => void;
  singleAsset?: boolean;
}

export default function CustomField({ editorHost }: { editorHost?: EditorHost } = {}) {
  const sdk = useAppSdk();
  const contextConfig = useAppConfig();
  const profilesAssetIssues = useProfilesAssetIssues();
  const appConfig = editorHost?.appConfig ?? contextConfig;
  const customField = editorHost ? undefined : sdk?.location.CustomField;
  const fieldConfig = editorHost ? editorHost.fieldConfig : readFieldConfig(customField);
  const editorHostRef = useRef(editorHost);
  editorHostRef.current = editorHost;
  const compact = useMemo(() => {
    const resolved = resolveCompactViewConfig(fieldConfig, appConfig);
    if (!editorHost?.singleAsset) return resolved;
    return { ...resolved, mode: "SingleSelect" as const, maxLimit: 1 };
  }, [appConfig, editorHost?.singleAsset, fieldConfig]);
  const fieldCropConfig = useMemo(
    () => resolveCropConfig(fieldConfig, appConfig),
    [fieldConfig, appConfig]
  );
  const videoDefaults = useMemo(() => resolveVideoDefaults(fieldConfig, appConfig), [fieldConfig, appConfig]);
  const additionalFields = useMemo(
    () => resolveAdditionalFields(fieldConfig, appConfig),
    [fieldConfig, appConfig]
  );
  const presentationOptions = [["controls", "Show controls"]] as const;
  const initialPlaybackOptions = (
    [
      ["autoplay", "Autoplay"],
      ["muted", "Mute"],
      ["loop", "Loop"],
    ] as const
  );

  const [settings, setSettings] = useState<BynderImageSettings>(() => parseSavedSettings(null));
  const [thumbSettings, setThumbSettings] = useState(settings);
  const [assets, setAssets] = useState<ParsedBynderAsset[]>([]);
  const [assetReady, setAssetReady] = useState(false);
  const [changedOnLoad, setChangedOnLoad] = useState(false);
  const [bynderTokenTick, setBynderTokenTick] = useState(0);
  const [originalSizeBlocked, setOriginalSizeBlocked] = useState(false);
  const [editorBooting, setEditorBooting] = useState(false);
  const [missingProfile, setMissingProfile] = useState<string>();
  const [panelAsset, setPanelAsset] = useState<ParsedBynderAsset | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [mobilePickRequest, setMobilePickRequest] = useState<{ id: string; nonce: number }>();
  const [desktopPickRequest, setDesktopPickRequest] = useState<{ id: string; nonce: number }>();
  const [urlDialog, setUrlDialog] = useState<{
    mode: ManualUrlDialogMode;
    rowId?: string;
    lockedType?: ManualAssetType;
    initialUrl?: string;
  } | null>(null);
  const heldMobile = useRef(new Map<string, NonNullable<SavedBynderAsset["mobile"]>>());
  const heldSameCrop = useRef(
    new Map<string, { focalPoint: FocalPoint; transform: BynderImageSettings["transform"]; mirror?: true }>()
  );
  const shellRef = useRef<HTMLDivElement>(null);
  const lastSaved = useRef("");
  const hydrated = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cropConfig = useMemo(
    () => withActiveProfile(fieldCropConfig, settings.profile, settings.profileSettings),
    [fieldCropConfig, settings.profile, settings.profileSettings]
  );

  const activeAsset = assets.find((item) => item.id === settings.activeAssetId) ?? null;
  const focused =
    activeAsset && (!isDocumentAsset(activeAsset) || isManualUrlAsset(activeAsset)) ? activeAsset : null;
  const focusedIsVideo = isVideoAsset(focused);
  const focusedIsDocument = isDocumentAsset(focused);
  const focusedIsManual = isManualUrlAsset(focused);
  const desktopMobileMode = cropConfig.desktopMobileMode !== false;
  const activeViewport = desktopMobileMode ? resolveActiveViewport(settings) : "desktop";
  const onViewportRef = useRef(editorHost?.onViewport);
  onViewportRef.current = editorHost?.onViewport;
  useEffect(() => {
    onViewportRef.current?.(activeViewport);
  }, [activeViewport]);
  const focusedSaved = savedAssetById(settings, focused?.id);
  const sameMobileAsset = desktopMobileMode && !focusedSaved?.differentMobileAsset;
  const mobileDiverged = Boolean(sameMobileAsset && focusedSaved?.mobile);
  const liveCrop = { focalPoint: settings.focalPoint, transform: settings.transform, mirror: settings.mirror };
  const cropsLinked =
    sameMobileAsset &&
    viewportCropsEqual(
      activeViewport === "desktop" ? liveCrop : viewportCrop(focusedSaved, "desktop") ?? liveCrop,
      activeViewport === "mobile" ? liveCrop : viewportCrop(focusedSaved, "mobile") ?? liveCrop
    );
  const focalCentered = percent(settings.focalPoint.x) === "50" && percent(settings.focalPoint.y) === "50";
  const viewportsIdentical =
    sameMobileAsset && (focusedIsVideo || profileCropsCanMatch(cropConfig.active));
  const profileName = isCustomProfile(cropConfig.profile)
    ? "Customize"
    : (cropConfig.profile && cropConfig.profiles[cropConfig.profile]?.name) ||
      cropConfig.profile ||
      "Original aspect ratio";
  const desktopAspect = viewportImageSize(
    cropConfig.active.desktop,
    viewportAssetSize(focusedSaved, "desktop")
  ).aspectRatio;
  const mobileAspect = viewportImageSize(
    cropConfig.active.mobile,
    viewportAssetSize(focusedSaved, "mobile")
  ).aspectRatio;
  const activeAspect = activeViewport === "mobile" ? mobileAspect : desktopAspect;

  useEffect(() => {
    if (focused) {
      setPanelAsset(focused);
      return;
    }
    setPanelAsset((current) =>
      current && assets.some((item) => item.id === current.id) ? current : null
    );
  }, [assets, focused]);

  useEffect(() => {
    if (!focused) {
      setEditorOpen(false);
      return;
    }
    setEditorOpen(true);
  }, [focused?.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (settingsRef.current !== settings) return;
      setThumbSettings(settings);
    }, assetIdentity(thumbSettings) === assetIdentity(settings) ? 1000 : 0);
    return () => window.clearTimeout(timer);
  }, [settings, thumbSettings]);

  useFieldFrameHeight(sdk, shellRef, focused?.id, editorOpen, assets.length);
  const fallbackTransform = useMemo(
    () => applyCropConfig(defaultTransform(), cropConfig, "desktop"),
    [cropConfig]
  );
  const fallbackMobileTransform = useMemo(
    () => applyCropConfig(defaultTransform(), cropConfig, "mobile"),
    [cropConfig]
  );
  const editorTransform = applyCropConfig(
    settings.transform,
    cropConfig,
    activeViewport,
    displaySize(focusedSaved, focused, activeViewport)
  );
  const thumbs = useMemo(() => {
    const next: Record<string, { desktop: ReturnType<typeof listThumbForAsset>; mobile: ReturnType<typeof listThumbForAsset> }> =
      {};
    const sized = (
      slice: ReturnType<typeof cropSliceForAsset>,
      viewport: ViewportKind,
      saved: SavedBynderAsset | undefined,
      parsed: ParsedBynderAsset
    ) => ({
      ...slice,
      transform: applyCropConfig(
        slice.transform ?? defaultTransform(),
        cropConfig,
        viewport,
        displaySize(saved, parsed, viewport)
      ),
    });
    for (const asset of assets) {
      const saved = thumbSettings.assets?.find((item) => item.id === asset.id);
      if (isVideoAsset(asset) || (isManualUrlAsset(asset) && !isDocumentAsset(asset))) {
        const deskNatural = {
          width: saved?.origWidth ?? asset.width,
          height: saved?.origHeight ?? asset.height,
        };
        const thumb = listThumbForAsset({
          asset: { ...asset, width: deskNatural.width, height: deskNatural.height },
          datAllowed: false,
          slot: LIST_THUMB_DESKTOP,
          naturalSize: deskNatural,
        });
        if (!desktopMobileMode) {
          next[asset.id] = { desktop: thumb, mobile: thumb };
          continue;
        }
        const separateMobile = Boolean(saved?.differentMobileAsset && saved.mobile?.id);
        const mobileIsManual = Boolean(saved?.mobile && isManualUrlAsset(saved.mobile));
        const mobileFile = separateMobile
          ? {
              id: saved!.mobile!.id!,
              name: saved!.mobile!.name,
              type: saved!.mobile!.type,
              source: saved!.mobile!.source,
              transformBaseUrl: saved!.mobile!.transformBaseUrl,
              webImage: saved!.mobile!.webImage,
              url: saved!.mobile!.url,
              origWidth: saved!.mobile!.origWidth,
              origHeight: saved!.mobile!.origHeight,
            }
          : undefined;
        // Linked desktop+mobile: same source ratio on both thumbs. Separate Bynder
        // mobile keeps its crop/profile frame; separate URL mobile stays natural.
        if (mobileFile && !mobileIsManual && !isVideoAsset(asset)) {
          const mobile = sized(
            cropSliceForAsset(thumbSettings, asset.id, "mobile", fallbackMobileTransform),
            "mobile",
            saved,
            asset
          );
          const mobileSource: ParsedBynderAsset = {
            ...asset,
            id: mobileFile.id,
            name: mobileFile.name,
            type: mobileFile.type,
            source: undefined,
            transformBaseUrl: mobileFile.transformBaseUrl,
            sourceUrl: mobileFile.webImage?.url || mobileFile.transformBaseUrl || "",
            width: mobileFile.origWidth,
            height: mobileFile.origHeight,
            fileType: undefined,
            fileSize: undefined,
          };
          next[asset.id] = {
            desktop: thumb,
            mobile: listThumbForAsset({
              asset: mobileSource,
              live: mobile,
              datAllowed: Boolean(mobileSource.transformBaseUrl),
              fallbackTransform: fallbackMobileTransform,
              slot: LIST_THUMB_MOBILE,
            }),
          };
          continue;
        }
        const mobNatural = mobileFile
          ? { width: mobileFile.origWidth, height: mobileFile.origHeight }
          : deskNatural;
        const mobileSource: ParsedBynderAsset = mobileFile
          ? {
              ...asset,
              id: mobileFile.id,
              name: mobileFile.name,
              type: mobileFile.type,
              source: mobileIsManual ? "url" : asset.source,
              transformBaseUrl: mobileFile.transformBaseUrl,
              sourceUrl: mobileFile.webImage?.url || mobileFile.url || mobileFile.transformBaseUrl || "",
              width: mobNatural.width,
              height: mobNatural.height,
              fileType: undefined,
              fileSize: undefined,
            }
          : { ...asset, width: deskNatural.width, height: deskNatural.height };
        next[asset.id] = {
          desktop: thumb,
          mobile: listThumbForAsset({
            asset: mobileSource,
            datAllowed: false,
            slot: LIST_THUMB_MOBILE,
            naturalSize: mobNatural,
          }),
        };
        continue;
      }
      const desktop = sized(
        cropSliceForAsset(thumbSettings, asset.id, "desktop", fallbackTransform),
        "desktop",
        saved,
        asset
      );
      const thumb = listThumbForAsset({
        asset,
        live: desktop,
        datAllowed: !isDocumentAsset(asset),
        fallbackTransform,
        slot: LIST_THUMB_DESKTOP,
      });
      if (!desktopMobileMode) {
        next[asset.id] = { desktop: thumb, mobile: thumb };
        continue;
      }
      const mobile = sized(
        cropSliceForAsset(thumbSettings, asset.id, "mobile", fallbackMobileTransform),
        "mobile",
        saved,
        asset
      );
      const mobileFile = saved?.mobile?.id
        ? {
            id: saved.mobile.id,
            name: saved.mobile.name,
            type: saved.mobile.type,
            source: saved.mobile.source,
            transformBaseUrl: saved.mobile.transformBaseUrl,
            webImage: saved.mobile.webImage,
            url: saved.mobile.url,
            origWidth: saved.mobile.origWidth,
            origHeight: saved.mobile.origHeight,
          }
        : undefined;
      const mobileIsManual = Boolean(mobileFile && isManualUrlAsset(mobileFile));
      const mobileSource: ParsedBynderAsset = mobileFile
        ? {
            ...asset,
            id: mobileFile.id,
            name: mobileFile.name,
            type: mobileFile.type,
            source: mobileIsManual ? "url" : undefined,
            transformBaseUrl: mobileFile.transformBaseUrl,
            sourceUrl:
              mobileFile.webImage?.url || mobileFile.url || mobileFile.transformBaseUrl || "",
            width: mobileFile.origWidth,
            height: mobileFile.origHeight,
            fileType: undefined,
            fileSize: undefined,
          }
        : asset;
      next[asset.id] = {
        desktop: thumb,
        mobile: listThumbForAsset({
          asset: mobileSource,
          live: mobileIsManual ? undefined : mobile,
          datAllowed:
            !mobileIsManual &&
            !isDocumentAsset(mobileSource) &&
            Boolean(mobileSource.transformBaseUrl),
          fallbackTransform: mobileIsManual ? undefined : fallbackMobileTransform,
          slot: LIST_THUMB_MOBILE,
          naturalSize: mobileIsManual
            ? { width: mobileFile?.origWidth, height: mobileFile?.origHeight }
            : undefined,
        }),
      };
    }
    return next;
  }, [assets, cropConfig, desktopMobileMode, fallbackMobileTransform, fallbackTransform, thumbSettings]);

  const persistPolicy = useMemo(() => resolvePersistPolicy(fieldConfig, appConfig), [fieldConfig, appConfig]);

  const persist = useCallback((next: BynderImageSettings) => {
    const payload = buildSettingsPayload(next, {
      profile: next.profile,
      profileSettings: next.profileSettings ?? cropConfig.active,
      omitWebImage: persistPolicy.omitWebImage,
      omitName: persistPolicy.omitName,
      authorFields: additionalFields.fields,
    });
    const prepared = desktopMobileMode ? payload : withoutDesktopMobile(payload);
    settingsRef.current = prepared;
    setSettings(prepared);
    const host = editorHostRef.current;
    if (host) host.onDraft(persistedPayload(prepared));
    return prepared;
  }, [additionalFields.fields, cropConfig, desktopMobileMode, persistPolicy.omitName, persistPolicy.omitWebImage]);

  const onProfileChange = useCallback(
    (name: string) => {
      const source = settingsRef.current;
      if (name === CUSTOM_PROFILE_ID) {
        const asset = savedAssetById(source, source.activeAssetId);
        const nextSettings = customProfileSettings(
          source.profileSettings ?? cropConfig.active,
          viewportAssetSize(asset, "desktop"),
          viewportAssetSize(asset, "mobile")
        );
        persist({
          ...stashActiveCrop(source, source.activeAssetId),
          profile: CUSTOM_PROFILE_ID,
          profileSettings: nextSettings,
        });
        setMissingProfile(undefined);
        return;
      }
      const next = withActiveProfile(fieldCropConfig, name || undefined);
      persist({
        ...stashActiveCrop(source, source.activeAssetId),
        profile: next.profile,
        profileSettings: next.active,
      });
      setMissingProfile(undefined);
    },
    [cropConfig.active, fieldCropConfig, persist]
  );

  const onCustomAspect = useCallback(
    (aspectRatio: string) => {
      const source = settingsRef.current;
      if (!isCustomProfile(source.profile)) return;
      const current = source.profileSettings ?? cropConfig.active;
      const viewport = activeViewport === "mobile" ? "mobile" : "desktop";
      const slice = viewport === "mobile" ? current.mobile : current.desktop;
      if (slice === aspectRatio) return;
      persist({
        ...source,
        profile: CUSTOM_PROFILE_ID,
        profileSettings: withViewportAspect(current, viewport, aspectRatio),
      });
    },
    [activeViewport, cropConfig.active, persist]
  );

  const applyAssets = useCallback(
    (rawAssets: unknown[], nextFocusedId?: string, sizes?: Map<string, { width?: number; height?: number }>) => {
      const source = settingsRef.current;
      const parsedList = parseBynderAssets(rawAssets);
      const ids = parsedList.map((item) => item.id);
      const selectableId = (id?: string) => {
        if (!id || !ids.includes(id)) return undefined;
        const asset = parsedList.find((item) => item.id === id);
        if (!asset) return undefined;
        if (isDocumentAsset(asset) && !isManualUrlAsset(asset)) return undefined;
        return id;
      };
      const focusedId = selectableId(nextFocusedId) ?? selectableId(source.activeAssetId);
      const focusedAsset = focusedId ? parsedList.find((item) => item.id === focusedId) ?? null : null;
      const slimmed = slimPersistedAssets(rawAssets, {
        omitWebImage: persistPolicy.omitWebImage,
        omitName: persistPolicy.omitName,
      });
      const incoming = asSavedAssets(slimmed) ?? [];
      const previous = pruneAssets(stashActiveCrop(source, source.activeAssetId), ids) ?? [];
      const previousById = new Map(previous.map((asset) => [asset.id, asset]));
      const withVideoDefaults = (asset: SavedBynderAsset, parsed?: ParsedBynderAsset): SavedBynderAsset => {
        if (!parsed || !isVideoAsset(parsed) || asset.video) return asset;
        return { ...asset, video: { ...videoDefaults } };
      };
      const nextAssets: SavedBynderAsset[] = incoming.map((identity) => {
        const existing = previousById.get(identity.id);
        const parsed = parsedList.find((item) => item.id === identity.id);
        if (isDocumentAsset(identity) || isDocumentAsset(parsed)) {
          const manualDoc = isManualUrlAsset(identity) || isManualUrlAsset(existing);
          return {
            id: identity.id,
            name: identity.name ?? existing?.name,
            type: "DOCUMENT",
            ...(manualDoc ? { source: "url" as const } : {}),
            url: identity.url ?? existing?.url,
            downloadUrl: manualDoc ? undefined : identity.downloadUrl ?? existing?.downloadUrl,
            ...(manualDoc && typeof (identity.alt ?? existing?.alt) === "string"
              ? { alt: identity.alt ?? existing?.alt }
              : {}),
            ...(manualDoc && (identity.mobile || existing?.mobile)
              ? { mobile: identity.mobile ?? existing?.mobile }
              : {}),
            ...(manualDoc && (identity.differentMobileAsset || existing?.differentMobileAsset)
              ? { differentMobileAsset: true as const }
              : {}),
            ...(identity.additional || existing?.additional
              ? { additional: identity.additional ?? existing?.additional }
              : {}),
          };
        }
        if (existing) {
          const sized = sizes?.get(identity.id);
          const origWidth = existing.origWidth ?? identity.origWidth ?? sized?.width;
          const origHeight = existing.origHeight ?? identity.origHeight ?? sized?.height;
          const merged = {
            ...existing,
            name: identity.name ?? existing.name,
            type: identity.type ?? existing.type,
            ...(isManualUrlAsset(identity) || isManualUrlAsset(existing) ? { source: "url" as const } : {}),
            transformBaseUrl: identity.transformBaseUrl ?? existing.transformBaseUrl,
            webImage: identity.webImage ?? existing.webImage,
            ...(origWidth ? { origWidth } : {}),
            ...(origHeight ? { origHeight } : {}),
          };
          return withVideoDefaults(
            isManualUrlAsset(merged) ? merged : applyCropConfigToAssetCrop(merged, cropConfig),
            parsed
          );
        }
        const sized = sizes?.get(identity.id);
        const origWidth = identity.origWidth ?? sized?.width;
        const origHeight = identity.origHeight ?? sized?.height;
        const manualNew = isManualUrlAsset(identity);
        return withVideoDefaults(
          {
            ...identity,
            ...(manualNew ? {} : seedAssetCrop(cropConfig, { origWidth, origHeight })),
            ...(origWidth ? { origWidth } : {}),
            ...(origHeight ? { origHeight } : {}),
            alt: identity.alt ?? parsed?.alt ?? "",
            ...(identity.mobile?.id
              ? { differentMobileAsset: true as const, mobile: identity.mobile }
              : {}),
          },
          parsed
        );
      });
      const isNewAsset = Boolean(focusedAsset && focusedId && !previousById.has(focusedId));
      const viewport =
        desktopMobileMode && focusedAsset && !isNewAsset && !nextFocusedId
          ? resolveActiveViewport(source)
          : "desktop";
      const savedCrop = focusedId ? viewportCrop(nextAssets.find((asset) => asset.id === focusedId), viewport) : undefined;
      const storedAlt = focusedId ? nextAssets.find((asset) => asset.id === focusedId)?.alt : undefined;
      const alt = focusedAsset
        ? typeof storedAlt === "string"
          ? storedAlt
          : focusedAsset.alt ?? ""
        : undefined;

      const payload = buildSettingsPayload(
        {
          ...source,
          alt,
          transform: focusedAsset
            ? applyCropConfig(savedCrop?.transform ?? source.transform, cropConfig, viewport)
            : source.transform,
          focalPoint: focusedAsset
            ? savedCrop?.focalPoint ?? (isNewAsset ? { ...cropConfig.defaults.focalPoint } : source.focalPoint)
            : source.focalPoint,
          mirror: focusedAsset
            ? isNewAsset
              ? savedMirror(savedCrop) ?? (cropConfig.defaults.mirror ? true : undefined)
              : savedMirror(savedCrop)
            : source.mirror,
        },
        {
          assets: nextAssets,
          activeAssetId: focusedAsset?.id,
          activeViewport: focusedAsset && viewport === "mobile" ? "mobile" : undefined,
          profile: source.profile,
          profileSettings: source.profileSettings ?? cropConfig.active,
          omitWebImage: persistPolicy.omitWebImage,
          omitName: persistPolicy.omitName,
          authorFields: additionalFields.fields,
        }
      );
      const next = desktopMobileMode ? payload : withoutDesktopMobile(payload);
      settingsRef.current = next;
      setAssets(parsedList);
      setAssetReady(true);
      setSettings(next);
    },
    [additionalFields.fields, cropConfig, desktopMobileMode, persistPolicy.omitName, persistPolicy.omitWebImage, videoDefaults]
  );

  const onCompactSelect = useCallback(
    (rawAssets: unknown[], additionalInfo?: unknown) => {
      if (!rawAssets.length) return;
      const incoming = normalizeCompactAssets(rawAssets, additionalInfo);
      const sizes = new Map<string, { width?: number; height?: number }>();
      for (const raw of rawAssets) {
        const parsed = parseBynderAsset(raw);
        const id = parsed?.databaseId ?? parsed?.id;
        if (id) sizes.set(id, assetPixelSize(raw, additionalInfo));
      }
      const current = settingsRef.current;
      const previousIds = new Set(parseBynderAssets(current.assets ?? []).map((item) => item.id));
      const incomingParsed = parseBynderAssets(incoming);
      const firstNew = incomingParsed.find((item) => !previousIds.has(item.id) && !isDocumentAsset(item));
      const nextRaw = carrySeparateMobile(
        current.assets ?? [],
        applyPickerSelection({
          current: current.assets ?? [],
          incoming,
          mode: compact.mode,
          focusedId: focused?.id,
          maxLimit: compact.maxLimit,
        })
      );
      applyAssets(nextRaw, firstNew?.id, sizes);
    },
    [applyAssets, compact.maxLimit, compact.mode, focused?.id]
  );

  const onCompactRemove = useCallback(
    (id: string) => {
      const remaining = (settingsRef.current.assets ?? []).filter((raw) => {
        const parsed = parseBynderAssets([raw])[0];
        return parsed && parsed.id !== id;
      });
      applyAssets(remaining);
    },
    [applyAssets]
  );

  const onFocusAsset = useCallback(
    (id: string, viewport?: ViewportKind) => {
      const parsed = assets.find((item) => item.id === id);
      if (!parsed || (isDocumentAsset(parsed) && !isManualUrlAsset(parsed))) return;
      const source = settingsRef.current;
      const currentViewport = resolveActiveViewport(source);
      const nextViewport =
        !desktopMobileMode ? "desktop" : viewport ?? (id === focused?.id ? currentViewport : "desktop");
      const sameThumb = id === focused?.id && nextViewport === currentViewport;
      if (sameThumb) {
        setEditorOpen((open) => !open);
        return;
      }
      setEditorOpen(true);
      const stashed = stashActiveCrop(source, focused?.id);
      const crop = viewportCrop(savedAssetById(stashed, id), nextViewport);
      const savedRow = savedAssetById(stashed, id);
      const separateMobile = Boolean(savedRow?.differentMobileAsset && savedRow.mobile?.id);
      const storedAlt =
        nextViewport === "mobile" && separateMobile
          ? savedRow?.mobile?.alt
          : savedRow?.alt;
      const fallbackAlt = nextViewport === "mobile" && separateMobile ? "" : parsed.alt ?? "";
      persist({
        ...stashed,
        activeAssetId: id,
        activeViewport: nextViewport === "mobile" ? "mobile" : undefined,
        alt: typeof storedAlt === "string" ? storedAlt : fallbackAlt,
        focalPoint: crop?.focalPoint ?? { x: 0.5, y: 0.5 },
        mirror: savedMirror(crop),
        transform: applyCropConfig(crop?.transform ?? source.transform, cropConfig, nextViewport),
      });
    },
    [assets, cropConfig, desktopMobileMode, focused?.id, persist]
  );

  const onMatchDesktopCrop = useCallback(() => {
    if (!focused) return;
    const source = settingsRef.current;
    const stashed = stashActiveCrop(source, focused.id);
    const current = savedAssetById(stashed, focused.id);
    const desktop = viewportCrop(current, "desktop");
    const nextAssets = (stashed.assets ?? []).map((asset) => {
      if (asset.id !== focused.id) return asset;
      const cleared = withoutMobileCrop(asset);
      return (cleared ?? asset) as SavedBynderAsset;
    });
    persist({
      ...stashed,
      assets: nextAssets,
      activeViewport: "mobile",
      focalPoint: desktop?.focalPoint ?? { x: 0.5, y: 0.5 },
      mirror: savedMirror(desktop),
      transform: applyCropConfig(desktop?.transform ?? source.transform, cropConfig, "mobile"),
    });
  }, [cropConfig, focused, persist]);

  const onMatchMobileCrop = useCallback(() => {
    if (!focused) return;
    const source = settingsRef.current;
    const stashed = stashActiveCrop(source, focused.id);
    const current = savedAssetById(stashed, focused.id);
    const mobile = viewportCrop(current, "mobile");
    const focalPoint = mobile?.focalPoint ?? { x: 0.5, y: 0.5 };
    const nextAssets = (stashed.assets ?? []).map((asset) => {
      if (asset.id !== focused.id) return asset;
      const cleared = withoutMobileCrop(asset);
      return {
        ...(cleared ?? asset),
        focalPoint,
        mirror: savedMirror(mobile),
        transform: mobile?.transform ?? asset.transform,
      } as SavedBynderAsset;
    });
    persist({
      ...stashed,
      assets: nextAssets,
      activeViewport: undefined,
      focalPoint,
      mirror: savedMirror(mobile),
      transform: applyCropConfig(mobile?.transform ?? source.transform, cropConfig, "desktop"),
    });
  }, [cropConfig, focused, persist]);

  const lockedTypeForAsset = (row?: SavedBynderAsset | null): ManualAssetType =>
    row?.type?.toUpperCase() === "VIDEO"
      ? "VIDEO"
      : row?.type?.toUpperCase() === "DOCUMENT"
        ? "DOCUMENT"
        : "IMAGE";

  const requestMobilePick = (id: string) => {
    setMobilePickRequest({ id, nonce: Date.now() });
  };

  const chooseMobileUrl = (id: string) => {
    const row = savedAssetById(settingsRef.current, id);
    setUrlDialog({
      mode: "mobile",
      rowId: id,
      lockedType: lockedTypeForAsset(row),
      initialUrl: manualFileUrl(row?.mobile) ?? "",
    });
  };

  const requestDesktopReplace = (id: string) => {
    const row = savedAssetById(settingsRef.current, id);
    if (row && isManualUrlAsset(row)) {
      setUrlDialog({
        mode: "replace-desktop",
        rowId: id,
        lockedType: (row.type?.toUpperCase() === "VIDEO"
          ? "VIDEO"
          : row.type?.toUpperCase() === "DOCUMENT"
            ? "DOCUMENT"
            : "IMAGE") as ManualAssetType,
        initialUrl: manualFileUrl(row) ?? "",
      });
      return;
    }
    setDesktopPickRequest({ id, nonce: Date.now() });
  };

  const syncParsedAssets = useCallback((nextAssets: SavedBynderAsset[]) => {
    const parsed = parseBynderAssets(nextAssets);
    setAssets(parsed);
    setAssetReady(true);
  }, []);

  const applyMeasuredSize = useCallback(
    (assetId: string, viewport: ViewportKind, size: { width: number; height: number }) => {
      const source = settingsRef.current;
      const nextAssets = (source.assets ?? []).map((asset) => {
        if (asset.id !== assetId) return asset;
        if (viewport === "mobile" && asset.mobile?.id) {
          if (asset.mobile.origWidth === size.width && asset.mobile.origHeight === size.height) return asset;
          return {
            ...asset,
            mobile: { ...asset.mobile, origWidth: size.width, origHeight: size.height },
          };
        }
        if (asset.origWidth === size.width && asset.origHeight === size.height) return asset;
        return { ...asset, origWidth: size.width, origHeight: size.height };
      });
      if (nextAssets === source.assets) return;
      const changed = nextAssets.some((asset, index) => asset !== source.assets?.[index]);
      if (!changed) return;
      persist({ ...source, assets: nextAssets });
      syncParsedAssets(nextAssets);
    },
    [persist, syncParsedAssets]
  );

  const measureAndStore = useCallback(
    (assetId: string, viewport: ViewportKind, url: string | undefined, type?: string) => {
      if (!url || type?.toUpperCase() === "VIDEO" || type?.toUpperCase() === "DOCUMENT") return;
      void measureImageUrl(url).then((size) => {
        if (size) applyMeasuredSize(assetId, viewport, size);
      });
    },
    [applyMeasuredSize]
  );

  const onAddByUrl = useCallback(() => {
    setUrlDialog({ mode: "add" });
  }, []);

  const onCopyAssetValue = useCallback(async (id: string) => {
    const asset = savedAssetById(settingsRef.current, id);
    if (!asset) return;
    await writeAssetClipboardText(serializeAssetClipboard(asset));
  }, []);

  const onPasteAssetValue = useCallback(async (): Promise<"pasted" | "empty" | "invalid" | "filtered"> => {
    const text = await readAssetClipboardText();
    if (!text?.trim()) return "empty";
    const parsed = parseAssetClipboard(text);
    if (!parsed.length) return "invalid";
    const allowed = filterClipboardAssetsByTypes(parsed, compact.assetTypes);
    if (!allowed.length) return "filtered";

    const source = settingsRef.current;
    const maxLimit = Math.max(1, compact.maxLimit || 1);
    const merged = mergePastedAssets({
      current: source.assets ?? [],
      pasted: allowed,
      maxLimit,
      focusedId: source.activeAssetId,
    });
    const activeId = merged.affectedIds[0] ?? merged.assets[0]?.id;
    const payload = buildSettingsPayload(
      {
        ...source,
        alt: "",
        focalPoint: source.focalPoint,
        transform: source.transform,
        mirror: undefined,
      },
      {
        assets: merged.assets,
        activeAssetId: activeId,
        activeViewport: undefined,
        profile: source.profile,
        profileSettings: source.profileSettings ?? cropConfig.active,
        omitWebImage: persistPolicy.omitWebImage,
        omitName: persistPolicy.omitName,
        authorFields: additionalFields.fields,
      }
    );
    const next = desktopMobileMode ? payload : withoutDesktopMobile(payload);
    settingsRef.current = next;
    setSettings(next);
    syncParsedAssets(next.assets ?? []);
    setEditorOpen(Boolean(activeId));
    for (const asset of next.assets ?? []) {
      if (!merged.affectedIds.includes(asset.id)) continue;
      if (isManualUrlAsset(asset) && !isVideoAsset(asset) && !isDocumentAsset(asset)) {
        measureAndStore(asset.id, "desktop", manualFileUrl(asset), asset.type);
      }
    }
    return "pasted";
  }, [
    additionalFields.fields,
    compact.assetTypes,
    compact.maxLimit,
    cropConfig.active,
    desktopMobileMode,
    measureAndStore,
    persistPolicy.omitName,
    persistPolicy.omitWebImage,
    syncParsedAssets,
  ]);

  const onConfirmManualUrl = useCallback(
    (result: { url: string; type: ManualAssetType }) => {
      const dialog = urlDialog;
      setUrlDialog(null);
      if (!dialog) return;
      const source = settingsRef.current;

      if (dialog.mode === "add") {
        const created = createManualUrlAsset({
          url: result.url,
          type: result.type,
          videoDefaults,
        });
        if (!created) return;
        const nextAssets = [...(source.assets ?? []), created];
        const payload = buildSettingsPayload(
          {
            ...source,
            alt: created.alt ?? "",
            focalPoint: source.focalPoint,
            transform: source.transform,
            mirror: undefined,
          },
          {
            assets: nextAssets,
            activeAssetId: created.id,
            activeViewport: undefined,
            profile: source.profile,
            profileSettings: source.profileSettings ?? cropConfig.active,
            omitWebImage: persistPolicy.omitWebImage,
            omitName: persistPolicy.omitName,
            authorFields: additionalFields.fields,
          }
        );
        const next = desktopMobileMode ? payload : withoutDesktopMobile(payload);
        settingsRef.current = next;
        setSettings(next);
        syncParsedAssets(next.assets ?? []);
        setEditorOpen(true);
        measureAndStore(
          created.id,
          "desktop",
          created.transformBaseUrl || manualFileUrl(created) || result.url,
          created.type
        );
        return;
      }

      if (!dialog.rowId) return;
      const current = savedAssetById(source, dialog.rowId);
      if (!current) return;
      const updated =
        dialog.mode === "mobile"
          ? withManualFileUrl(current, result.url, "mobile")
          : withManualFileUrl(current, result.url, "desktop");
      if (!updated) return;
      const nextAssets = (source.assets ?? []).map((asset) => (asset.id === dialog.rowId ? updated : asset));
      const viewport = dialog.mode === "mobile" ? "mobile" : "desktop";
      const alt =
        viewport === "mobile" && updated.mobile?.id
          ? updated.mobile.alt ?? ""
          : updated.alt ?? "";
      persist({
        ...source,
        assets: nextAssets,
        activeAssetId: dialog.rowId,
        activeViewport: viewport === "mobile" ? "mobile" : undefined,
        alt,
      });
      syncParsedAssets(nextAssets);
      setEditorOpen(true);
      measureAndStore(
        dialog.rowId,
        viewport,
        result.url,
        viewport === "mobile" ? updated.mobile?.type ?? updated.type : updated.type
      );
    },
    [
      additionalFields.fields,
      cropConfig.active,
      desktopMobileMode,
      measureAndStore,
      persist,
      persistPolicy.omitName,
      persistPolicy.omitWebImage,
      syncParsedAssets,
      urlDialog,
      videoDefaults,
    ]
  );

  const onRemoveMobileAsset = useCallback(
    (id: string) => {
      const source = settingsRef.current;
      const stashed = stashActiveCrop(source, source.activeAssetId);
      const current = savedAssetById(stashed, id);
      if (current?.mobile?.id) heldMobile.current.set(id, current.mobile);
      const nextAssets = (stashed.assets ?? []).map((asset) => {
        if (asset.id !== id) return asset;
        const cleared = withoutMobileCrop(asset);
        return (cleared ?? asset) as SavedBynderAsset;
      });
      const desktop = savedAssetById({ assets: nextAssets }, id);
      const viewingRow = source.activeAssetId === id;
      persist({
        ...stashed,
        assets: nextAssets,
        activeViewport: viewingRow ? "desktop" : source.activeViewport,
        focalPoint: viewingRow ? desktop?.focalPoint ?? source.focalPoint : source.focalPoint,
        mirror: viewingRow ? savedMirror(desktop) : source.mirror,
        transform: viewingRow ? desktop?.transform ?? source.transform : source.transform,
      });
    },
    [persist]
  );

  const onDifferentAssetChange = (useDifferent: boolean) => {
    if (!focused || !supportsSeparateMobileAsset(focused)) return;
    const source = settingsRef.current;
    const stashed = stashActiveCrop(source, focused.id);
    const current = savedAssetById(stashed, focused.id);
    const videoRow = isVideoAsset(focused);
    const manualRow = isManualUrlAsset(focused);

    if (videoRow || manualRow) {
      if (!useDifferent && current?.mobile?.id) heldMobile.current.set(focused.id, current.mobile);
      const remembered = useDifferent ? heldMobile.current.get(focused.id) : undefined;
      const nextAssets = (stashed.assets ?? []).map((asset) => {
        if (asset.id !== focused.id) return asset;
        if (!useDifferent) {
          const cleared = withoutMobileCrop(asset);
          return (cleared ?? asset) as SavedBynderAsset;
        }
        if (remembered?.id) {
          return {
            ...asset,
            differentMobileAsset: true as const,
            mobile: {
              ...remembered,
              ...(videoRow
                ? { video: remembered.video ?? asset.video ?? videoDefaults }
                : {}),
            },
          };
        }
        const { mobile: _mobile, ...rest } = asset;
        return { ...rest, differentMobileAsset: true as const };
      });
      persist({
        ...stashed,
        assets: nextAssets,
        activeViewport: useDifferent ? "mobile" : "desktop",
      });
      setEditorOpen(true);
      return;
    }

    const desktopCrop = {
      focalPoint: current?.focalPoint ?? source.focalPoint,
      transform: current?.transform ?? source.transform,
      mirror: savedMirror(current),
    };
    if (useDifferent) heldSameCrop.current.set(focused.id, desktopCrop);
    if (!useDifferent && current?.mobile?.id) {
      heldMobile.current.set(focused.id, current.mobile);
    }
    const remembered = useDifferent ? heldMobile.current.get(focused.id) : undefined;
    const sameCrop = heldSameCrop.current.get(focused.id) ?? desktopCrop;
    const nextAssets = (stashed.assets ?? []).map((asset) => {
      if (asset.id !== focused.id) return asset;
      if (!useDifferent) {
        const cleared = withoutMobileCrop(asset);
        const restored = sameCrop;
        return {
          ...(cleared ?? asset),
          focalPoint: restored.focalPoint,
          mirror: savedMirror(restored),
          transform: restored.transform,
        } as SavedBynderAsset;
      }
      if (remembered?.id) {
        return { ...asset, differentMobileAsset: true as const, mobile: remembered };
      }
      const { mobile: _mobile, ...rest } = asset;
      return {
        ...rest,
        focalPoint: desktopCrop.focalPoint,
        mirror: desktopCrop.mirror,
        transform: desktopCrop.transform,
        differentMobileAsset: true as const,
      };
    });
    const clearedTransform = {
      ...source.transform,
      width: null,
      height: null,
      aspect: null,
    };
    persist({
      ...stashed,
      assets: nextAssets,
      activeViewport: useDifferent ? "mobile" : "desktop",
      focalPoint: useDifferent
        ? remembered?.id
          ? remembered.focalPoint ?? { x: 0.5, y: 0.5 }
          : { x: 0.5, y: 0.5 }
        : sameCrop.focalPoint ?? { x: 0.5, y: 0.5 },
      mirror: useDifferent ? (remembered?.id ? savedMirror(remembered) : undefined) : savedMirror(sameCrop),
      transform: useDifferent
        ? remembered?.id
          ? remembered.transform ?? clearedTransform
          : clearedTransform
        : sameCrop.transform ?? clearedTransform,
    });
    setEditorOpen(true);
  };

  const onReplaceDesktop = useCallback(
    (rowId: string, rawAssets: unknown[], additionalInfo?: unknown) => {
      const incoming = normalizeCompactAssets(rawAssets, additionalInfo);
      const parsed = parseBynderAssets(incoming)[0];
      const saved = asSavedAssets(
        slimPersistedAssets(incoming, {
          omitWebImage: persistPolicy.omitWebImage,
          omitName: persistPolicy.omitName,
        })
      )?.[0];
      if (!parsed || !saved) return;
      const source = settingsRef.current;
      const stashed = stashActiveCrop(source, rowId);
      const size = originalSize(saved, rawAssets[0], additionalInfo);
      const seeded = seedAssetCrop(cropConfig, size);
      const focalPoint = seeded.focalPoint ?? { x: 0.5, y: 0.5 };
      const nextAssets = (stashed.assets ?? []).map((asset) => {
        if (asset.id !== rowId) return asset;
        if (isDocumentAsset(parsed) || isDocumentAsset(saved)) {
          return {
            id: saved.id,
            name: saved.name,
            type: "DOCUMENT" as const,
            url: saved.url,
            downloadUrl: saved.downloadUrl,
            ...(saved.additional ? { additional: saved.additional } : {}),
          };
        }
        const { origWidth: _w, origHeight: _h, ...kept } = asset;
        const keepMobile =
          (isImageAsset(parsed) && isImageAsset(asset.mobile)) ||
          (isVideoAsset(parsed) && isVideoAsset(asset.mobile));
        const { mobile: _mobile, differentMobileAsset: _split, ...withoutMobile } = kept;
        return {
          ...withoutMobile,
          id: saved.id,
          name: saved.name,
          type: saved.type,
          transformBaseUrl: saved.transformBaseUrl,
          webImage: saved.webImage,
          ...size,
          focalPoint,
          transform: seeded.transform,
          ...(keepMobile ? { mobile: asset.mobile, differentMobileAsset: asset.differentMobileAsset } : {}),
        };
      });
      const document = isDocumentAsset(parsed);
      setAssets((current) => current.map((item) => (item.id === rowId ? parsed : item)));
      persist({
        ...stashed,
        assets: nextAssets,
        activeAssetId: document ? undefined : saved.id,
        ...(document
          ? { activeViewport: undefined }
          : {
              activeViewport: "desktop" as const,
              focalPoint,
              mirror: undefined,
              transform: seeded.transform ?? defaultTransform(),
            }),
      });
      if (!document) setEditorOpen(true);
    },
    [cropConfig, persist, persistPolicy.omitName, persistPolicy.omitWebImage]
  );

  const onSelectMobile = useCallback(
    (rowId: string, rawAssets: unknown[], additionalInfo?: unknown) => {
      const incoming = normalizeCompactAssets(rawAssets, additionalInfo);
      const parsed = parseBynderAssets(incoming)[0];
      const saved = asSavedAssets(
        slimPersistedAssets(incoming, {
          omitWebImage: persistPolicy.omitWebImage,
          omitName: persistPolicy.omitName,
        })
      )?.[0];
      if (!parsed || !saved || !supportsSeparateMobileAsset(parsed)) return;
      const source = settingsRef.current;
      const stashed = stashActiveCrop(source, rowId);
      const desktop = (stashed.assets ?? []).find((asset) => asset.id === rowId);
      if (!desktop || !supportsSeparateMobileAsset(desktop)) return;
      if (isVideoAsset(desktop) !== isVideoAsset(parsed)) return;
      if (isDocumentAsset(desktop) !== isDocumentAsset(parsed)) return;
      const size = originalSize(saved, rawAssets[0], additionalInfo);
      const videoMobile = isVideoAsset(desktop);
      const documentMobile = isDocumentAsset(desktop);
      const seeded = videoMobile || documentMobile ? undefined : seedAssetCrop(cropConfig, size);
      const nextAssets = (stashed.assets ?? []).map((asset) => {
        if (asset.id !== rowId) return asset;
        const sameFile = saved.id === asset.id;
        return {
          ...asset,
          differentMobileAsset: true as const,
          mobile: {
            ...(videoMobile
              ? {
                  video: asset.mobile?.video ?? asset.video ?? videoDefaults,
                }
              : documentMobile
                ? {}
                : {
                    focalPoint: seeded?.focalPoint,
                    transform: applyCropConfig(
                      seeded?.transform ?? defaultTransform(),
                      cropConfig,
                      "mobile",
                      size
                    ),
                  }),
            id: saved.id,
            name: saved.name,
            type: saved.type,
            transformBaseUrl: saved.transformBaseUrl,
            webImage: saved.transformBaseUrl ? undefined : saved.webImage,
            ...size,
            alt: sameFile ? asset.alt ?? parsed.alt ?? "" : parsed.alt ?? "",
          },
        };
      });
      const mobile = nextAssets.find((asset) => asset.id === rowId)?.mobile;
      persist({
        ...stashed,
        assets: nextAssets,
        activeAssetId: rowId,
        activeViewport: "mobile",
        ...(videoMobile || documentMobile || isManualUrlAsset(desktop)
          ? { alt: mobile?.alt ?? "" }
          : {
              focalPoint: mobile?.focalPoint ?? { x: 0.5, y: 0.5 },
              mirror: savedMirror(mobile),
              transform: mobile?.transform ?? source.transform,
              alt: mobile?.alt ?? "",
            }),
      });
      setEditorOpen(true);
    },
    [cropConfig, persist, persistPolicy.omitName, persistPolicy.omitWebImage, videoDefaults]
  );

  const onCompactReorder = useCallback(
    (ids: string[]) => {
      const current = settingsRef.current.assets ?? [];
      const byId = new Map<string, unknown>();
      for (const raw of current) {
        const parsed = parseBynderAsset(raw);
        if (parsed) byId.set(parsed.id, raw);
      }
      const next = ids.map((id) => byId.get(id)).filter((item): item is unknown => item != null);
      if (next.length !== current.length) return;
      applyAssets(next);
    },
    [applyAssets]
  );

  useEffect(() => {
    const host = editorHostRef.current;
    if (hydrated.current || (!host && !customField)) return;
    try {
      const raw = host ? host.initialValue : customField!.field.getData();
      const { settings: prepared, changed, missingProfile: missing } = hydrateFieldValue(raw, {
        cropConfig: fieldCropConfig,
        omitWebImage: persistPolicy.omitWebImage,
        omitName: persistPolicy.omitName,
        authorFields: additionalFields.fields,
      });
      const limited = host?.singleAsset && prepared.assets && prepared.assets.length > 1
        ? { ...prepared, assets: prepared.assets.slice(0, 1) }
        : prepared;
      const payload = persistedPayload(limited);
      lastSaved.current = host || changed ? "" : safeJsonStringify(payload);
      setChangedOnLoad(changed);
      setMissingProfile(missing);
      settingsRef.current = limited;
      setSettings(limited);
      const parsedList = parseBynderAssets(limited.assets);
      if (parsedList.length) setAssets(parsedList);
      else {
        const fromSettings = assetFromSettings(limited);
        setAssets(fromSettings ? [fromSettings] : []);
      }
      if (host) host.onDraft(payload);
    } catch (error) {
      console.error("Bynder Image Settings hydrate failed", error);
    } finally {
      hydrated.current = true;
      setAssetReady(true);
    }
  }, [additionalFields.fields, customField, fieldCropConfig, persistPolicy.omitName, persistPolicy.omitWebImage]);

  useEffect(() => {
    const entry = customField?.entry as { onSave?: (callback: () => void) => void } | undefined;
    entry?.onSave?.(() => setChangedOnLoad(false));
  }, [customField]);

  const lastDriverValueRef = useRef<string | undefined>(undefined);
  const [drivenKey, setDrivenKey] = useState<string | undefined>(undefined);
  const onProfileChangeRef = useRef(onProfileChange);
  onProfileChangeRef.current = onProfileChange;
  const fieldCropConfigRef = useRef(fieldCropConfig);
  fieldCropConfigRef.current = fieldCropConfig;
  const profileDriverKey = fieldCropConfig.profileDriver ? JSON.stringify(fieldCropConfig.profileDriver) : "";
  useEffect(() => {
    const driver = fieldCropConfigRef.current.profileDriver;
    if (!driver || !assetReady || editorHostRef.current || !customField) return;
    const entry = customField.entry as
      | {
          getField?: (uid: string) => { getData: () => unknown };
          getDraftData?: () => Promise<unknown>;
          onChange?: (callback: (data: unknown) => void) => void;
        }
      | undefined;
    if (!entry) {
      console.warn("[bynder-profile-driver] entry API unavailable; cannot watch", driver.listenTo);
      return;
    }

    const readLive = (data: unknown): { present: boolean; value: unknown } => {
      const direct = liveSiblingRaw(driver.listenTo, data);
      if (direct.present) return direct;
      const nested = (data as { entry?: unknown } | null)?.entry;
      return nested ? liveSiblingRaw(driver.listenTo, nested) : direct;
    };

    const apply = (rawValue: unknown, reason: string) => {
      const nextKey = normalizeDriverValue(rawValue);
      if (nextKey === lastDriverValueRef.current) return;
      lastDriverValueRef.current = nextKey;
      setDrivenKey(nextKey);
      const target = resolveDrivenProfile(driver, rawValue, fieldCropConfigRef.current);
      console.info(`[bynder-profile-driver] ${reason}: ${driver.listenTo} = ${JSON.stringify(nextKey)} -> profile`, target ?? "(original)");
      if ((target ?? undefined) !== (settingsRef.current.profile ?? undefined)) {
        onProfileChangeRef.current(target ?? "");
      }
    };

    const initialRaw = readSiblingFieldData(entry, driver.listenTo);
    lastDriverValueRef.current = normalizeDriverValue(initialRaw);
    setDrivenKey(lastDriverValueRef.current);
    console.info("[bynder-profile-driver] watching", driver.listenTo, "initial", lastDriverValueRef.current);
    if (!settingsRef.current.profile && lastDriverValueRef.current !== undefined) {
      const target = resolveDrivenProfile(driver, initialRaw, fieldCropConfigRef.current);
      if (target) onProfileChangeRef.current(target);
    }

    let active = true;
    let loggedEvent = false;
    entry.onChange?.((data: unknown) => {
      if (!active) return;
      if (!loggedEvent) {
        loggedEvent = true;
        console.info("[bynder-profile-driver] entry change events are arriving");
      }
      const live = readLive(data);
      if (live.present) apply(live.value, "entry change");
    });

    // Host change events are not delivered reliably to field iframes, so also poll the draft.
    // getDraftData() holds only unsaved changes; a missing key means the saved value still applies.
    let polling = false;
    const poll = async () => {
      if (!active || polling || document.visibilityState === "hidden" || !entry.getDraftData) return;
      polling = true;
      try {
        const draft = await entry.getDraftData();
        if (!active) return;
        const fromDraft = readLive(draft);
        if (fromDraft.present) apply(fromDraft.value, "draft poll");
        else apply(readSiblingFieldData(entry, driver.listenTo), "saved value");
      } catch (error) {
        console.warn("[bynder-profile-driver] getDraftData failed; polling stopped", error);
        window.clearInterval(timer);
      } finally {
        polling = false;
      }
    };
    const timer = window.setInterval(() => void poll(), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [assetReady, customField, profileDriverKey]);

  const minAssets = compact.minLimit ?? 0;
  const assetCount = settings.assets?.length ?? 0;
  const meetsMinAssets = assetCount >= minAssets;
  const minAssetsMessage =
    minAssets <= 0 || meetsMinAssets
      ? undefined
      : minAssets === 1
        ? "Select at least 1 asset before saving."
        : `Select at least ${minAssets} assets before saving.`;
  const requiredAdditionalFields = useMemo(
    () => additionalFields.fields.filter((field) => field.required),
    [additionalFields.fields]
  );
  const optionalAdditionalFields = useMemo(
    () => additionalFields.fields.filter((field) => !field.required),
    [additionalFields.fields]
  );
  const summaryColumns = useMemo(
    () => summaryAdditionalFields(additionalFields.fields),
    [additionalFields.fields]
  );
  const summaryCells = useMemo(
    () => formatSummaryCells(additionalFields.fields, settings.assets),
    [additionalFields.fields, settings.assets]
  );
  const additionalIssues = useMemo(
    () => additionalFieldIssues(additionalFields.fields, settings.assets),
    [additionalFields.fields, settings.assets]
  );
  const fieldValidityMessage = minAssetsMessage ?? additionalIssues[0];
  const fieldIsValid = !fieldValidityMessage;

  useEffect(() => {
    if (!customField || editorHost) return;
    const field = customField.field as {
      setValidity?: (isValid: boolean, options?: { message?: string }) => void;
    };
    if (typeof field.setValidity !== "function") return;
    if (fieldIsValid) field.setValidity(true);
    else field.setValidity(false, { message: fieldValidityMessage });
  }, [customField, editorHost, fieldIsValid, fieldValidityMessage]);

  useEffect(() => rememberBynderSession(() => setBynderTokenTick((tick) => tick + 1)), []);

  useEffect(() => {
    if (!assetReady) return;
    for (const asset of settingsRef.current.assets ?? []) {
      if (!isManualUrlAsset(asset) || isVideoAsset(asset) || isDocumentAsset(asset)) continue;
      if (!asset.origWidth || !asset.origHeight) {
        measureAndStore(asset.id, "desktop", manualFileUrl(asset), asset.type);
      }
      if (
        asset.differentMobileAsset &&
        asset.mobile?.id &&
        isManualUrlAsset(asset.mobile) &&
        (!asset.mobile.origWidth || !asset.mobile.origHeight)
      ) {
        measureAndStore(asset.id, "mobile", manualFileUrl(asset.mobile), asset.mobile.type ?? asset.type);
      }
    }
  }, [assetReady, measureAndStore, settings.assets]);

  useEffect(() => {
    if (!assetReady || !compact.portalUrl) return undefined;
    const ids = missingOriginalSizeIds(settingsRef.current.assets);
    if (!ids.length) {
      setOriginalSizeBlocked(false);
      return undefined;
    }
    let cancelled = false;
    void fetchOriginalPixelSizes(compact.portalUrl, ids).then((sizes) => {
      if (cancelled) return;
      const latest = settingsRef.current;
      const assets = mergeOriginalSizes(latest.assets, sizes);
      if (!assets) {
        setOriginalSizeBlocked(missingOriginalSizeIds(latest.assets).length > 0);
        return;
      }
      persist({ ...latest, assets });
      setOriginalSizeBlocked(false);
      setChangedOnLoad(true);
    });
    return () => {
      cancelled = true;
    };
  }, [assetReady, bynderTokenTick, compact.portalUrl, persist]);

  useEffect(() => {
    if (!assetReady) return undefined;
    const host = editorHostRef.current;
    if (!host && !customField?.field) return undefined;
    const payload = persistedPayload(settings);
    const serialized = safeJsonStringify(payload);
    if (!serialized || serialized === lastSaved.current) return undefined;
    if (host) {
      host.onDraft(payload);
      lastSaved.current = serialized;
      return undefined;
    }
    const timer = window.setTimeout(() => {
      try {
        const done = customField!.field.setData(payload);
        lastSaved.current = serialized;
        if (done && typeof (done as Promise<unknown>).then === "function") {
          void (done as Promise<unknown>).catch((error) => {
            console.error("Bynder Image Settings setData failed", error);
          });
        }
      } catch (error) {
        console.error("Bynder Image Settings setData failed", error);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [assetReady, customField, settings]);

  const panel = focused ?? panelAsset;
  const focusedMobileIsManual = Boolean(
    focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id && isManualUrlAsset(focusedSaved.mobile)
  );
  const editingManualUrl =
    focusedIsManual || (activeViewport === "mobile" && focusedMobileIsManual);
  const showCropChrome =
    Boolean(panel) && isImageAsset(panel) && !focusedIsManual && !(activeViewport === "mobile" && focusedMobileIsManual);
  const showUrlAssetChrome = Boolean(focused) && (focusedIsVideo || editingManualUrl);
  const focusedAspectWarnings = useMemo(() => {
    if (!focusedSaved) return [];
    const deskManual = isManualUrlAsset(focusedSaved);
    const separate = Boolean(focusedSaved.differentMobileAsset && focusedSaved.mobile?.id);
    const mobManual = separate ? isManualUrlAsset(focusedSaved.mobile) : deskManual;
    if (!deskManual && !mobManual) return [];
    return manualAspectWarnings({
      desktop: deskManual
        ? { width: focusedSaved.origWidth, height: focusedSaved.origHeight }
        : undefined,
      mobile: separate
        ? { width: focusedSaved.mobile?.origWidth, height: focusedSaved.mobile?.origHeight }
        : { width: focusedSaved.origWidth, height: focusedSaved.origHeight },
      separateMobile: separate,
      expectedDesktop: deskManual ? cropConfig.active.desktop : undefined,
      expectedMobile: mobManual ? cropConfig.active.mobile : undefined,
    });
  }, [cropConfig.active.desktop, cropConfig.active.mobile, focusedSaved]);
  const hasDatUrl = Boolean(panel?.transformBaseUrl);
  const datActive = hasDatUrl;
  const profileOptions = profileSelectOptions(cropConfig, desktopMobileMode);
  const lockedProfile = lockedDrivenProfile(cropConfig.profileDriver, drivenKey, cropConfig);
  const profileLockMismatch = Boolean(lockedProfile && cropConfig.profile !== lockedProfile);
  const transformFields = {
    value: editorTransform,
    datEnabled: datActive,
    allowFit: cropConfig.allowFit,
    profiles: profileOptions,
    showProfile: profileOptions.length > 0,
    profile: cropConfig.profile ?? "",
    profileLocked: Boolean(lockedProfile),
  };
  const previewSrc = panel?.sourceUrl;
  const mobileAssetPreview =
    activeViewport === "mobile" && focusedSaved?.mobile?.id
      ? focusedSaved.mobile.webImage?.url ?? focusedSaved.mobile.transformBaseUrl
      : undefined;
  const editorSrc = mobileAssetPreview || previewSrc;
  const deliveryPayload = useMemo(() => persistedPayload(settings), [settings]);
  const deliveryUrls = useMemo(() => {
    const next: Record<string, { desktop?: string; mobile?: string }> = {};
    for (const asset of settings.assets ?? []) {
      if (isDocumentAsset(asset)) {
        if (!isManualUrlAsset(asset)) continue;
        next[asset.id] = {
          desktop: asset.url,
          mobile: asset.mobile?.url || asset.url,
        };
        continue;
      }
      if (isVideoAsset(asset) || isManualUrlAsset(asset)) {
        next[asset.id] = {
          desktop: asset.webImage?.url || asset.url,
          mobile: asset.mobile?.webImage?.url || asset.mobile?.url || asset.webImage?.url || asset.url,
        };
        continue;
      }
      const desktop = composeBynderImageUrl(deliveryPayload, { assetId: asset.id, viewport: "desktop" });
      const mobile = composeBynderImageUrl(deliveryPayload, { assetId: asset.id, viewport: "mobile" });
      next[asset.id] = {
        ...(desktop ? { desktop } : {}),
        ...(mobile ? { mobile } : {}),
      };
    }
    return next;
  }, [deliveryPayload, settings.assets]);
  const activeDatUrl =
    focusedIsVideo || focusedIsManual
      ? activeViewport === "mobile" && focusedSaved?.mobile
        ? manualFileUrl(focusedSaved.mobile) || manualFileUrl(focusedSaved) || editorSrc || previewSrc
        : manualFileUrl(focusedSaved) || editorSrc || previewSrc
      : datActive && focused
        ? composeBynderImageUrl(deliveryPayload, { viewport: activeViewport, assetId: focused.id })
        : undefined;
  const copyUrl = activeDatUrl || editorSrc || previewSrc || "";
  const fitPreview =
    editorTransform.operation === "fit" && activeDatUrl ? activeDatUrl : undefined;
  const editorImage = fitPreview || editorSrc || previewSrc || "";
  const editorBootKey =
    editorOpen && !focusedIsVideo && !focusedIsDocument ? `${focused?.id ?? ""}:${activeViewport}` : "";

  useEffect(() => {
    if (!editorBootKey || !editorImage) {
      setEditorBooting(false);
      return undefined;
    }
    const src = editorImage;
    let cancelled = false;
    const img = new Image();
    const done = () => {
      if (!cancelled) setEditorBooting(false);
    };
    img.onload = done;
    img.onerror = done;
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      setEditorBooting(false);
      return undefined;
    }
    setEditorBooting(true);
    return () => {
      cancelled = true;
    };
    // The skeleton covers the first open of this asset and viewport, not later transform URL changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorBootKey]);

  const onFocalChange = (focalPoint: FocalPoint) => {
    persist(
      stashActiveCrop(
        {
          ...settings,
          focalPoint: { x: roundCoord(focalPoint.x), y: roundCoord(focalPoint.y) },
        },
        focused?.id
      )
    );
  };

  const onPercentChange = (axis: "x" | "y", raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    onFocalChange({ ...settings.focalPoint, [axis]: n / 100 });
  };

  const patchFocusedAsset = (update: (asset: SavedBynderAsset) => SavedBynderAsset) => {
    if (!focused?.id) return;
    const assets = (settings.assets ?? []).map((asset) => (asset.id === focused.id ? update(asset) : asset));
    persist({ ...settings, assets });
  };

  const patchAdditional = (property: string, value: string | number | boolean | undefined) => {
    if (!focused?.id) return;
    const field = additionalFields.fields.find((item) => item.property === property);
    if (!field) return;
    const assets = applyAdditionalValue(settings.assets ?? [], focused.id, field, value);
    persist({ ...settings, assets });
  };

  const patchVideo = (key: keyof VideoPlayback, value: boolean) => {
    if (!focusedIsVideo) return;
    const editMobile =
      activeViewport === "mobile" && Boolean(focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id);
    patchFocusedAsset((asset) => {
      const desktopVideo = asset.video ?? videoDefaults;
      if (!editMobile) {
        return { ...asset, video: { ...desktopVideo, [key]: value } };
      }
      const mobile = asset.mobile ?? {};
      return {
        ...asset,
        mobile: {
          ...mobile,
          video: { ...(mobile.video ?? desktopVideo), [key]: value },
        },
      };
    });
  };

  const focusedViewportVideoUrl =
    activeViewport === "mobile" && focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id
      ? manualFileUrl(focusedSaved.mobile)
      : manualFileUrl(focusedSaved);
  const focusedIsEmbed = Boolean(focusedViewportVideoUrl && isVideoEmbedUrl(focusedViewportVideoUrl));
  const playback =
    focusedIsVideo && activeViewport === "mobile" && focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id
      ? focusedSaved.mobile.video ?? focusedSaved.video ?? videoDefaults
      : focusedSaved?.video ?? videoDefaults;
  const showVideoPlayback =
    !focusedIsEmbed &&
    (!focusedSaved?.differentMobileAsset ||
      activeViewport === "desktop" ||
      Boolean(focusedSaved?.mobile?.id));

  if (!customField && !editorHost) {
    return (
      <div className="bynder-settings" ref={shellRef}>
        <p className="notice">This view only works as a Custom Field location.</p>
      </div>
    );
  }

  if (additionalFields.error) {
    return (
      <div className="bynder-settings" ref={shellRef}>
        <div className="notice-card error" role="alert">
          <h3>Invalid field config</h3>
          <p>{additionalFields.error}</p>
        </div>
      </div>
    );
  }

  if (!compact.portalUrl) {
    return (
      <div className="bynder-settings" ref={shellRef}>
        <div className="notice-card">
          <h3>Connect a Bynder portal</h3>
          <p>
            Set <code>bynderPortalUrl</code> in App Configuration, or override it on this field’s Config
            Parameter.
          </p>
          <pre>{`{
  "bynderPortalUrl": "acme.getbynder.com",
  "profiles": ["hero", "card"],
  "defaultProfile": "hero"
}`}</pre>
        </div>
      </div>
    );
  }

  if (!assetReady) {
    return (
      <div className="bynder-settings" ref={shellRef}>
        <p className="notice">Loading…</p>
      </div>
    );
  }

  return (
    <div className="bynder-settings" ref={shellRef}>
      <header className="header">
        <div>
          <h2>Bynder Asset Settings</h2>
          <p>
            {focused?.name
              ? `${focused.name}${assets.length > 1 ? ` · ${assets.length} assets` : ""}`
              : assets.length
                ? `${assets.length} asset${assets.length === 1 ? "" : "s"}`
                : "Pick a Bynder asset. Images get crop and focal point; videos keep their natural aspect."}
          </p>
        </div>
      </header>

      {minAssetsMessage ? (
        <div className="notice-card error compact" role="alert">
          <strong>Not enough assets.</strong> {minAssetsMessage}
        </div>
      ) : null}
      {additionalIssues.length ? (
        <div className="notice-card error compact" role="alert">
          <strong>Additional fields.</strong> {additionalIssues.join(" ")}
        </div>
      ) : null}

      {originalSizeBlocked ? (
        <div className="notice-card warning compact" role="status">
          <strong>Original file size is not on this entry yet.</strong> Open the Bynder picker so Bynder can
          sign in, then close it. You do not need to choose the asset again. This field will read the original
          width and height and show Unsaved changes. Save the entry to keep them.
        </div>
      ) : null}

      {changedOnLoad ? (
        <div className="notice-card warning compact unsaved-notice" role="status">
          {editorHost ? (
            <>
              <strong>Unsaved changes.</strong> These settings were updated to match the current configuration.
              Save to keep them.
            </>
          ) : (
            <>
              <strong>Unsaved changes.</strong> This field’s settings changed since the entry was last saved, so its
              saved value was updated to match (for example the render profile or the original image size). Save
              the entry to keep it.
            </>
          )}
        </div>
      ) : null}

      {missingProfile ? (
        <div className="notice-card warning compact" role="status">
          <strong>Render profile “{missingProfile}” is no longer in App Configuration.</strong> This entry keeps
          its saved aspect ratio, file type, and quality. Pick another profile to update them.
        </div>
      ) : null}
      {cropConfig.fieldProfileErrors.length ? (
        <div className="notice-card warning compact" role="alert">
          <strong>This field’s profile config has a problem.</strong>
          <ul>
            {cropConfig.fieldProfileErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {profilesAssetIssues.length ? (
        <div className="notice-card warning compact" role="alert">
          <strong>Shared render profiles could not be fully loaded.</strong>
          <ul>
            {profilesAssetIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {profileLockMismatch ? (
        <div className="notice-card error compact" role="alert">
          <strong>Render profile does not match the variant.</strong>
          <p>
            This entry is saved with “{cropConfig.profile ? cropConfig.profile : "Original aspect ratio"}”, but the
            variant locks it to “{lockedProfile}”. Change the variant to another value and back to apply it.
          </p>
        </div>
      ) : null}

      <CompactPicker
        compact={compact}
        portalUrl={compact.portalUrl}
        assets={assets}
        thumbs={thumbs}
        focusedId={focused?.id}
        activeViewport={activeViewport}
        onFocus={onFocusAsset}
        onSelect={onCompactSelect}
        onRemove={onCompactRemove}
        onRemoveMobile={onRemoveMobileAsset}
        onReorder={onCompactReorder}
        desktopMobileMode={desktopMobileMode}
        separateMobileIds={settings.assets?.filter((asset) => asset.differentMobileAsset).map((asset) => asset.id)}
        linkedIds={settings.assets
          ?.filter((asset) => {
            if (asset.differentMobileAsset || asset.mobile?.id) return false;
            if (isVideoAsset(asset) || isManualUrlAsset(asset)) return true;
            if (!profileCropsCanMatch(cropConfig.active)) return false;
            if (!asset.mobile) return true;
            return viewportCropsEqual(asset, asset.mobile);
          })
          .map((asset) => asset.id)}
        emptyMobileIds={settings.assets
          ?.filter((asset) => asset.differentMobileAsset && !asset.mobile?.id)
          .map((asset) => asset.id)}
        mobilePickRequest={mobilePickRequest}
        desktopPickRequest={desktopPickRequest}
        onSelectMobile={onSelectMobile}
        onReplaceDesktop={onReplaceDesktop}
        onAddByUrl={onAddByUrl}
        onSelectMobileUrl={(id) => chooseMobileUrl(id)}
        onReplaceDesktopUrl={(id) => requestDesktopReplace(id)}
        onCopyValue={onCopyAssetValue}
        onPasteValue={onPasteAssetValue}
        summaryColumns={summaryColumns.map((field) => ({ property: field.property, label: field.label }))}
        summaryCells={summaryCells}
        deliveryUrls={deliveryUrls}
        mobileFiles={Object.fromEntries(
          (settings.assets ?? [])
            .filter((asset) => asset.differentMobileAsset && asset.mobile?.id)
            .map((asset) => [
              asset.id,
              {
                id: asset.mobile!.id!,
                name: asset.mobile!.name,
                type: asset.mobile!.type,
                sourceUrl:
                  asset.mobile!.webImage?.url || asset.mobile!.url || asset.mobile!.transformBaseUrl,
              },
            ])
        )}
      />

      {urlDialog ? (
        <ManualUrlDialog
          open
          mode={urlDialog.mode}
          lockedType={urlDialog.lockedType}
          initialUrl={urlDialog.initialUrl}
          onCancel={() => setUrlDialog(null)}
          onConfirm={onConfirmManualUrl}
        />
      ) : null}
      {showCropChrome || showUrlAssetChrome ? (
      <div className={`crop-editor-collapse${focused ? " is-open" : ""}`} aria-hidden={!focused}>
        <div className="crop-editor-collapse-inner">
          {previewSrc || focusedIsManual || focusedIsVideo ? (
            <div className="crop-editor-frame">
              <div className="crop-editor-bar">
                <button
                  type="button"
                  className="crop-editor-toggle"
                  aria-expanded={editorOpen}
                  aria-controls="crop-editor-body"
                  onClick={() => setEditorOpen((open) => !open)}
                >
                  <ChevronIcon open={editorOpen} />
                  <span className="crop-editor-toggle-label">
                    {focusedIsVideo
                      ? "Video settings"
                      : focusedIsManual
                        ? "URL asset settings"
                        : "Edit Crop & Focal Point"}
                    {focused ? (
                      <span className="crop-editor-asset">
                        {activeViewport === "mobile" && focusedSaved?.mobile?.id
                          ? focusedSaved.mobile.name || focusedSaved.mobile.id
                          : focused.name ?? focused.id}
                      </span>
                    ) : null}
                    {focusedIsManual ? (
                      <span className="dat-badge is-url" title="Linked by URL — no Bynder crop or profiles">
                        URL
                      </span>
                    ) : focusedIsVideo ? (
                      <span className="dat-badge is-video" title="Bynder video asset">
                        Video
                      </span>
                    ) : hasDatUrl ? (
                      <span className="dat-badge" title="This Bynder asset has a DAT transform URL">
                        DAT capable
                      </span>
                    ) : (
                      <span className="dat-badge is-missing" title="This Bynder asset has no DAT transform URL">
                        Not DAT capable
                      </span>
                    )}
                  </span>
                </button>
              </div>

              <div
                id="crop-editor-body"
                className={`crop-editor-body${editorOpen ? " is-open" : ""}`}
                aria-hidden={!editorOpen}
              >
                <div className="crop-editor-body-inner">
          {focused && requiredAdditionalFields.length ? (
            <AdditionalFields
              className="is-required-block"
              fields={requiredAdditionalFields}
              values={authorValues(focusedSaved)}
              onChange={patchAdditional}
            />
          ) : null}
          {desktopMobileMode ? (
          <div className="viewport-toolbar">
            {(!focusedIsVideo && !editingManualUrl) || focusedSaved?.differentMobileAsset ? (
            <div
              className={
                focusedSaved?.differentMobileAsset ? "viewport-tabs is-split" : "viewport-tabs"
              }
              role="tablist"
              aria-label={
                focusedIsVideo || focusedIsManual ? "Asset viewport" : "Crop viewport"
              }
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeViewport === "desktop"}
                className={activeViewport === "desktop" ? "is-active" : ""}
                onClick={() => {
                  if (!focused) return;
                  if (activeViewport === "desktop") {
                    setEditorOpen(true);
                    return;
                  }
                  onFocusAsset(focused.id, "desktop");
                }}
              >
                Desktop
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeViewport === "mobile"}
                className={activeViewport === "mobile" ? "is-active" : ""}
                onClick={() => {
                  if (!focused) return;
                  if (activeViewport === "mobile") {
                    setEditorOpen(true);
                    return;
                  }
                  onFocusAsset(focused.id, "mobile");
                }}
              >
                {viewportsIdentical && !focusedIsVideo && !focusedIsManual ? (
                <span
                  className={mobileDiverged ? "viewport-link-icon is-broken" : "viewport-link-icon"}
                  title={mobileDiverged ? "Mobile does not match desktop" : "Mobile matches desktop"}
                  aria-hidden
                >
                  {mobileDiverged ? <UnlinkIcon /> : <LinkIcon />}
                </span>
                ) : null}
                Mobile
              </button>
            </div>
            ) : null}
            <label className="asset-switch">
              <input
                type="checkbox"
                role="switch"
                checked={Boolean(focusedSaved?.differentMobileAsset)}
                onChange={(event) => onDifferentAssetChange(event.target.checked)}
                aria-label={
                  focusedIsVideo
                    ? "Use a different video asset for mobile"
                    : focusedIsDocument
                      ? "Use a different document for mobile"
                      : focusedIsManual
                        ? "Use a different image for mobile"
                        : "Use a different asset for mobile"
                }
              />
              <span>
                {focusedIsVideo
                  ? "Use a different video asset for mobile"
                  : focusedIsDocument
                    ? "Use a different document for mobile"
                    : focusedIsManual
                      ? "Use a different image for mobile"
                      : "Use a different asset for mobile"}
              </span>
            </label>
          </div>
          ) : null}

          {focusedIsVideo || editingManualUrl ? (
            <div className="video-settings">
              {focusedSaved?.differentMobileAsset && activeViewport === "mobile" && !focusedSaved.mobile?.id ? (
                <div className="mobile-asset-cta-wrap">
                  <button type="button" className="mobile-asset-cta" onClick={() => focused && requestMobilePick(focused.id)}>
                    <span className="mobile-asset-cta-icon" aria-hidden>
                      +
                    </span>
                    {focusedIsVideo
                      ? "Select a mobile video"
                      : focusedIsDocument
                        ? "Select a mobile document"
                        : "Select a mobile image"}
                  </button>
                  <div className="asset-add-url is-trailing">
                    <span className="asset-add-url-lead">Or add by </span>
                    <button
                      type="button"
                      className="asset-add-url-btn"
                      onClick={() => focused && chooseMobileUrl(focused.id)}
                    >
                      URL
                    </button>
                    <InfoTooltip>{MANUAL_URL_LIMITATIONS}</InfoTooltip>
                  </div>
                </div>
              ) : null}
              {editingManualUrl &&
              !(focusedSaved?.differentMobileAsset && activeViewport === "mobile" && !focusedSaved.mobile?.id) ? (
                <label className="manual-url-field">
                  {activeViewport === "mobile" ? "Mobile file URL" : "File URL"}
                  <input
                    type="url"
                    value={
                      activeViewport === "mobile" && focusedSaved?.mobile?.id
                        ? manualFileUrl(focusedSaved.mobile) ?? ""
                        : manualFileUrl(focusedSaved) ?? ""
                    }
                    onChange={(event) => {
                      if (!focusedSaved) return;
                      const viewport =
                        activeViewport === "mobile" && focusedSaved.differentMobileAsset ? "mobile" : "desktop";
                      const updated = withManualFileUrl(focusedSaved, event.target.value, viewport);
                      if (!updated) return;
                      patchFocusedAsset(() => updated);
                      measureAndStore(
                        focusedSaved.id,
                        viewport,
                        event.target.value,
                        viewport === "mobile" ? updated.mobile?.type ?? updated.type : updated.type
                      );
                    }}
                    placeholder="https://cdn.example.com/path/file"
                  />
                </label>
              ) : null}
              {focusedAspectWarnings.length ? (
                <div className="notice-card warning compact" role="status">
                  <strong>Aspect ratio may not match this field.</strong>
                  <ul>
                    {focusedAspectWarnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {focusedIsVideo && showVideoPlayback ? (
              <>
              <fieldset className="video-options">
                <legend>
                  Presentation
                  {focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id
                    ? activeViewport === "mobile"
                      ? " · Mobile"
                      : " · Desktop"
                    : null}
                </legend>
                {presentationOptions.map(([key, label]) => (
                  <label key={key} className="video-option">
                    <input
                      type="checkbox"
                      checked={playback[key]}
                      onChange={(event) => patchVideo(key, event.target.checked)}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <fieldset className="video-options">
                <legend>
                  Initial Playback Settings
                  {focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id
                    ? activeViewport === "mobile"
                      ? " · Mobile"
                      : " · Desktop"
                    : null}
                </legend>
                {initialPlaybackOptions.map(([key, label]) => (
                  <label key={key} className="video-option">
                    <input
                      type="checkbox"
                      checked={playback[key]}
                      onChange={(event) => patchVideo(key, event.target.checked)}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              </>
              ) : null}
              {editingManualUrl && !focusedIsVideo ? (
                <label className="alt-field">
                  Alt text
                  <input
                    type="text"
                    value={
                      activeViewport === "mobile" && focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id
                        ? focusedSaved.mobile.alt ?? ""
                        : settings.alt ?? focusedSaved?.alt ?? ""
                    }
                    onChange={(event) => {
                      const value = event.target.value;
                      if (
                        activeViewport === "mobile" &&
                        focusedSaved?.differentMobileAsset &&
                        focusedSaved.mobile?.id
                      ) {
                        patchFocusedAsset((asset) => ({
                          ...asset,
                          mobile: { ...asset.mobile, alt: value },
                        }));
                        return;
                      }
                      persist(stashActiveCrop({ ...settings, alt: value }, focused?.id));
                    }}
                    placeholder="Describe this file"
                  />
                </label>
              ) : null}
              <AdditionalFields
                fields={optionalAdditionalFields}
                values={authorValues(focusedSaved)}
                onChange={patchAdditional}
              />
              {focused ? (
                <div className="editor-asset-actions">
                  <AssetToolbar
                    previewUrl={copyUrl || editorSrc || previewSrc}
                    copyUrl={copyUrl}
                    bynderUrl={
                      focusedIsManual
                        ? undefined
                        : bynderMediaUrl(
                            compact.portalUrl,
                            activeViewport === "mobile" && focusedSaved?.mobile?.id
                              ? { id: focusedSaved.mobile.id }
                              : focused
                          )
                    }
                    changeLabel={activeViewport === "mobile" ? "Change mobile asset" : "Change desktop asset"}
                    removeLabel={
                      activeViewport === "mobile" && focusedSaved?.differentMobileAsset
                        ? "Remove mobile asset (Use desktop for both)."
                        : "Remove"
                    }
                    onChange={() => {
                      if (activeViewport === "mobile") requestMobilePick(focused.id);
                      else requestDesktopReplace(focused.id);
                    }}
                    onRemove={() => {
                      if (activeViewport === "mobile" && focusedSaved?.differentMobileAsset) onRemoveMobileAsset(focused.id);
                      else onCompactRemove(focused.id);
                    }}
                    onCopyValue={() => onCopyAssetValue(focused.id)}
                  />
                </div>
              ) : null}
              {focusedIsVideo && !focusedIsManual ? (
              <section className="video-crop">
                <div className="video-dat-note">
                  <p>
                    DAT transforms such as cropping or resizing via URL parameters are unavailable for video assets. They can only be applied to image assets.
                  </p>
                  <p>
                    If you need to crop or modify this video, you must prepare it within Bynder first using one
                    of the following methods:{" "}
                    <a
                      href="https://support.bynder.com/hc/en-us/articles/14540950050322-How-To-Use-And-Manage-Videos-In-Studio"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Bynder Studio
                    </a>
                    ,{" "}
                    <a
                      href="https://support.bynder.com/hc/en-us/articles/16130743711890-Create-Video-Derivatives"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Custom Video Derivatives
                    </a>
                    , or{" "}
                    <a
                      href="https://support.bynder.com/hc/en-us/articles/360013870380-Trim-Videos-in-the-Asset-Bank"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Clip Video Tool
                    </a>
                    .
                  </p>
                </div>
              </section>
              ) : editingManualUrl ? (
              <section className="video-crop">
                <div className="video-dat-note">
                  <p>
                    {focusedIsEmbed
                      ? "YouTube and Vimeo links are embedded by the website. Presentation and playback settings are not stored here — the provider controls the player."
                      : "Linked URL assets have no Bynder crop, focal point, or render profiles. Images and documents need a direct file URL. Videos must be YouTube, Vimeo, or a Bynder file on assets.deltafaucet.com."}
                  </p>
                </div>
              </section>
              ) : null}
            </div>
          ) : (
            <>

          {isCustomProfile(cropConfig.profile) ? (
            <p className="notice-card warning compact custom-aspect-disclaimer" role="note">
              Customize saves this aspect ratio on the asset. It will not necessarily appear at this ratio in
              the browser. The React site decides how the image is rendered and at what size.
            </p>
          ) : null}

          {editorBooting ? (
            <EditorSkeleton width={fitPreviewBox(editorTransform).width} height={fitPreviewBox(editorTransform).height} />
          ) : (
          <div className="editor-row">
            <aside className="editor-fields">
              <div className="crop-fields-card">
                <div className="crop-fields-card-header">
                  <p className="crop-fields-card-profile">
                    <span className="crop-fields-card-kicker">Image Profile:</span>
                    <strong>{profileName}</strong>
                  </p>
                  <p className="crop-fields-card-profile">
                    <span className="crop-fields-card-kicker">Aspect Ratio:</span>
                    <strong>{activeAspect ?? "—"}</strong>
                  </p>
                </div>
                <div className="crop-fields-card-body">
              {transformFormHasFields(transformFields) ? (
              <div className="field-group">
                <div className="panel-title">
                  <span className="panel-title-label">{datActive ? "Transforms" : "Crop frame"}</span>
                  <InfoTooltip>
                    {isCustomProfile(cropConfig.profile)
                      ? "Drag the right edge of the preview to set the aspect ratio for this viewport. Past the edge of the canvas, the preview shrinks and the ratio keeps widening. File type and quality stay as they are. The site chooses the pixel widths."
                      : "The render profile sets the aspect ratio, file type, and quality. The site chooses the pixel widths, and delivery keeps each one inside the Bynder max dimension. The focal point decides which part of the photo is kept when the image is cropped."}
                  </InfoTooltip>
                </div>
                <TransformForm
                  {...transformFields}
                  onProfileChange={onProfileChange}
                  onChange={(transform) => persist(stashActiveCrop({ ...settings, transform }, focused?.id))}
                />
              </div>
              ) : null}
              {editorTransform.operation === "fit" ? null : (
              <div className="field-group">
                <div className="panel-title">
                  <span className="panel-title-label">Edit Crop &amp; Focal Point</span>
                  <InfoTooltip>
                    Drag the white circle, or click the image, to choose what stays in view when the image is
                    cropped. With more than one asset, this applies only to the highlighted thumbnail.
                  </InfoTooltip>
                </div>
                <label className="field">
                  <span>X %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={percent(settings.focalPoint.x)}
                    onChange={(event) => onPercentChange("x", event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Y %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={percent(settings.focalPoint.y)}
                    onChange={(event) => onPercentChange("y", event.target.value)}
                  />
                </label>
                <label className="asset-switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={settings.mirror === true}
                    onChange={(event) => {
                      const next = { ...settings, mirror: event.target.checked ? (true as const) : undefined };
                      if (!next.mirror) delete next.mirror;
                      persist(stashActiveCrop(next, focused?.id));
                    }}
                    aria-label="Mirror image"
                  />
                  <span>
                    Mirror
                    <InfoTooltip>
                      Flips the image left to right, across the vertical axis. Desktop and mobile stay in sync
                      until you change one of them. The site requests Bynder’s horizontal mirror after the crop.
                    </InfoTooltip>
                  </span>
                </label>
                {!focalCentered || (sameMobileAsset && !cropsLinked) ? (
                <div className="focal-reset-row">
                  {!focalCentered ? (
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => onFocalChange({ x: 0.5, y: 0.5 })}
                    >
                      <span>Reset center</span>
                    </button>
                  ) : null}
                  {sameMobileAsset && !cropsLinked && activeViewport === "mobile" ? (
                    <button type="button" className="linkish" onClick={onMatchDesktopCrop}>
                      <span>Match desktop</span>
                    </button>
                  ) : null}
                  {sameMobileAsset && !cropsLinked && activeViewport === "desktop" ? (
                    <button type="button" className="linkish" onClick={onMatchMobileCrop}>
                      <span>Match mobile</span>
                    </button>
                  ) : null}
                </div>
                ) : null}
              </div>
              )}
                </div>
              </div>
              {editorHost ? null : <div className="field-group">
                <div className="panel-title">
                  <span className="panel-title-label">
                    {focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id && activeViewport === "mobile"
                      ? "Mobile alt text"
                      : "Alt text"}
                  </span>
                  <InfoTooltip>
                    {focusedSaved?.differentMobileAsset && focusedSaved.mobile?.id
                      ? activeViewport === "mobile"
                        ? "Alt text for the mobile image only. Prefills from that asset’s Bynder metadata."
                        : "Alt text for the desktop image. The mobile image has its own alt text on the Mobile tab."
                      : "Prefills from Bynder metadata in this order: alt_text, alttext, alt, then description. You can overwrite it for this entry."}
                  </InfoTooltip>
                </div>
                <textarea
                  className="alt-input"
                  rows={3}
                  value={settings.alt ?? ""}
                  disabled={!focused}
                  placeholder={focused ? "Describe the image" : "Pick an asset first"}
                  onChange={(event) =>
                    persist(stashActiveCrop({ ...settings, alt: event.target.value }, focused?.id))
                  }
                />
              </div>}
              <AdditionalFields
                fields={optionalAdditionalFields}
                values={authorValues(focusedSaved)}
                onChange={patchAdditional}
              />
            </aside>
            <section className="editor-preview">
              {focusedSaved?.differentMobileAsset && activeViewport === "mobile" && !focusedSaved.mobile?.id ? (
                <div className="mobile-asset-cta-wrap">
                  <button type="button" className="mobile-asset-cta" onClick={() => focused && requestMobilePick(focused.id)}>
                    <span className="mobile-asset-cta-icon" aria-hidden>
                      +
                    </span>
                    Select a mobile asset
                  </button>
                  <div className="asset-add-url is-trailing">
                    <span className="asset-add-url-lead">Or add by </span>
                    <button
                      type="button"
                      className="asset-add-url-btn"
                      onClick={() => focused && chooseMobileUrl(focused.id)}
                    >
                      URL
                    </button>
                    <InfoTooltip>{MANUAL_URL_LIMITATIONS}</InfoTooltip>
                  </div>
                </div>
              ) : (
              <>
              <CropFocalEditor
                key={`${panel?.id ?? ""}:${activeViewport}`}
                src={editorImage}
                alt={panel?.name}
                focalPoint={settings.focalPoint}
                transform={editorTransform}
                mirror={settings.mirror === true}
                fitImage={Boolean(fitPreview)}
                customAspect={isCustomProfile(cropConfig.profile)}
                onAspectChange={onCustomAspect}
                onChange={onFocalChange}
              />
              {focused ? (
                <div className="editor-asset-actions">
                  <AssetToolbar
                    previewUrl={copyUrl || editorSrc || previewSrc}
                    copyUrl={copyUrl}
                    bynderUrl={bynderMediaUrl(
                      compact.portalUrl,
                      activeViewport === "mobile" && focusedSaved?.mobile?.id
                        ? { id: focusedSaved.mobile.id }
                        : focused
                    )}
                    changeLabel={activeViewport === "mobile" ? "Change mobile asset" : "Change desktop asset"}
                    removeLabel={
                      activeViewport === "mobile" && focusedSaved?.differentMobileAsset
                        ? "Remove mobile asset (Use desktop for both)."
                        : "Remove"
                    }
                    onChange={() => {
                      if (activeViewport === "mobile") requestMobilePick(focused.id);
                      else requestDesktopReplace(focused.id);
                    }}
                    onRemove={() => {
                      if (activeViewport === "mobile" && focusedSaved?.differentMobileAsset) onRemoveMobileAsset(focused.id);
                      else onCompactRemove(focused.id);
                    }}
                    onCopyValue={() => onCopyAssetValue(focused.id)}
                  />
                </div>
              ) : null}
              </>
              )}
            </section>
          </div>
          )}

          {!hasDatUrl ? (
            <p className="dat-error" role="status">
              This image is not DAT capable. CSS cropping will be needed.
            </p>
          ) : null}
            </>
          )}
                </div>
              </div>
        </div>
      ) : null}
        </div>
      </div>
      ) : null}
    </div>
  );
}
