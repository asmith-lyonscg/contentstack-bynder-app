import {
  DEFAULT_FOCAL_POINT,
  NEUTRAL_EXTEND_BACKGROUND,
  type AssetCropSettings,
  type FocalPoint,
  type ParsedBynderAsset,
  type TransformSettings,
} from "../types";
import { composeDatUrl, cssCropBox, normalizeFocalPoint, parseAspect } from "./composeDatUrl";
import { embedPosterUrl, isVideoEmbedUrl } from "../manualUrl";
import { isDocumentAsset, isManualUrlAsset, isVideoAsset } from "./parseAsset";

export const LIST_THUMB_MOBILE = { width: 200, height: 200 };
export const LIST_THUMB_DESKTOP = { width: 300, height: 200 };
export const LIST_THUMB_SLOT = LIST_THUMB_MOBILE;
/** US Letter, 8.5×11, reduced. Document rows use this instead of the image profile. */
export const DOCUMENT_THUMB_ASPECT = { w: 17, h: 22 };

export interface ListThumb {
  url: string;
  width: number;
  height: number;
  objectPosition: string;
  /** Left-right mirror of the thumb. Omitted when the DAT URL already includes mirror. */
  mirror?: boolean;
  caption?: string;
  /** Crop pixel size used to fit the thumb inside its max box. */
  aspectW?: number;
  aspectH?: number;
  /**
   * Fit / letterbox preview. `dat` loads the finished extend URL (object-fit fill).
   * `css` uses the original with contain + `letterbox` background, matching the editor fallback.
   */
  fit?: "dat" | "css";
  /** CSS background for `fit: "css"` (and transparent DAT over the thumb). */
  letterbox?: string;
}

export interface AssetListThumbs {
  desktop: ListThumb;
  mobile: ListThumb;
}

function objectPosition(focal: FocalPoint): string {
  const point = normalizeFocalPoint(focal);
  return `${point.x * 100}% ${point.y * 100}%`;
}

function naturalAspect(width?: number, height?: number): { w: number; h: number } | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const g = gcd(w, h);
  return { w: w / g, h: h / g };
}

/** CSS letterbox color for Fit when the thumb cannot load a DAT extend URL. */
export function fitLetterboxCss(transform: TransformSettings): string | undefined {
  if ((transform.operation || "fill") !== "fit") return undefined;
  const mode = transform.extendBackground ?? "auto";
  if (mode === "transparent") return "transparent";
  if (mode === "neutral") return NEUTRAL_EXTEND_BACKGROUND;
  if (mode === "white") return "#ffffff";
  // Legacy saved Fit crops; no longer offered in the letterbox picker.
  if (mode === "black") return "#000000";
  if (mode === "custom") {
    const raw = (transform.extendBackgroundColor ?? "").trim();
    if (!raw) return "#808080";
    return raw.startsWith("#") ? raw.slice(0, 9) : `#${raw.slice(0, 8)}`;
  }
  return "#dfe3ea";
}

/** DAT request size for a list thumb: crop aspect, scaled to fit the slot. */
function thumbDatBox(transform: TransformSettings, slot: { width: number; height: number }) {
  const box = cssCropBox(transform);
  const scale = Math.min(slot.width / box.width, slot.height / box.height);
  return {
    width: Math.max(1, Math.round(box.width * scale)),
    height: Math.max(1, Math.round(box.height * scale)),
  };
}

/**
 * List-row thumbnail. Fill uses the original with CSS cover + focal position.
 * Fit uses a DAT extend URL (letterbox included) when DAT is on; otherwise CSS contain.
 */
export function listThumbForAsset(input: {
  asset: ParsedBynderAsset;
  crop?: AssetCropSettings;
  live?: {
    focalPoint?: FocalPoint;
    transform?: TransformSettings;
    mirror?: boolean;
    url?: string;
  };
  datAllowed: boolean;
  fallbackTransform?: TransformSettings;
  slot?: { width: number; height: number };
  /**
   * Original file pixels. Videos and manual URL images use these (or `asset.width` /
   * `height`) for the thumb frame instead of a render-profile crop.
   */
  naturalSize?: { width?: number; height?: number };
}): ListThumb {
  const transform = input.live?.transform ?? input.crop?.transform ?? input.fallbackTransform;
  const focal = input.live?.focalPoint ?? input.crop?.focalPoint ?? DEFAULT_FOCAL_POINT;
  const mirror = input.live?.mirror === true || input.crop?.mirror === true;
  const datOn = Boolean(input.datAllowed && input.asset.transformBaseUrl);
  const size = input.slot ?? LIST_THUMB_SLOT;
  const document = isDocumentAsset(input.asset);
  const video = isVideoAsset(input.asset);
  const manual = isManualUrlAsset(input.asset);
  const embed = Boolean(input.asset.sourceUrl && isVideoEmbedUrl(input.asset.sourceUrl));
  const useNatural = video || manual || Boolean(input.naturalSize);
  const natural = useNatural
    ? naturalAspect(input.naturalSize?.width ?? input.asset.width, input.naturalSize?.height ?? input.asset.height)
    : undefined;
  // YouTube/Vimeo have no measured file size; default the frame to 16:9.
  const aspect = document
    ? DOCUMENT_THUMB_ASPECT
    : natural ?? (embed ? { w: 16, h: 9 } : undefined) ?? parseAspect(transform?.aspect);
  const caption = thumbCaption({
    aspect: document
      ? undefined
      : useNatural
        ? natural
          ? `${natural.w}:${natural.h}`
          : embed
            ? "16:9"
            : undefined
        : cropAspectLabel(transform),
    format: datOn && !video && !manual ? transform?.format : undefined,
    fileType: input.asset.fileType,
    fileSize: datOn && !video && !manual ? undefined : input.asset.fileSize,
  });

  const poster = input.asset.sourceUrl ? embedPosterUrl(input.asset.sourceUrl) : undefined;
  const sourceUrl = poster ?? (embed ? "" : input.asset.sourceUrl);
  const isFit =
    !document && !video && !manual && !embed && (transform?.operation || "fill") === "fit";

  if (isFit && transform) {
    const letterbox = fitLetterboxCss(transform);
    if (datOn && input.asset.transformBaseUrl) {
      const box = thumbDatBox(transform, size);
      const url = composeDatUrl(input.asset.transformBaseUrl, {
        transform: { ...transform, width: box.width, height: box.height },
        mirror,
      });
      if (url) {
        return {
          ...size,
          url,
          objectPosition: "50% 50%",
          caption,
          aspectW: aspect?.w,
          aspectH: aspect?.h,
          fit: "dat",
          // Kept for transparent DAT and for falling back to the original on load error.
          ...(letterbox ? { letterbox } : {}),
        };
      }
    }
    return {
      ...size,
      url: sourceUrl,
      objectPosition: "50% 50%",
      ...(mirror ? { mirror: true } : {}),
      caption,
      aspectW: aspect?.w,
      aspectH: aspect?.h,
      fit: "css",
      ...(letterbox ? { letterbox } : {}),
    };
  }

  return {
    ...size,
    // Never use a YouTube/Vimeo watch URL as <img src> — it is not an image.
    url: sourceUrl,
    objectPosition: document ? "0% 0%" : objectPosition(focal),
    ...(document || !mirror ? {} : { mirror: true }),
    caption,
    aspectW: aspect?.w,
    aspectH: aspect?.h,
  };
}

export function formatFileType(value?: string | null): string | undefined {
  if (!value) return undefined;
  const raw = value.trim().toLowerCase();
  if (!raw) return undefined;
  if (raw === "jpeg") return "JPG";
  if (raw === "jpg") return "JPG";
  if (raw === "png") return "PNG";
  if (raw === "webp") return "WebP";
  if (raw === "avif") return "AVIF";
  if (raw === "gif") return "GIF";
  return raw.toUpperCase();
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a || 1;
}

function cropAspectLabel(transform?: TransformSettings): string | undefined {
  const aspect = parseAspect(transform?.aspect);
  if (aspect) return `${aspect.w}:${aspect.h}`;
  if (!transform?.width || !transform.height) return undefined;
  const w = Math.max(1, Math.round(transform.width));
  const h = Math.max(1, Math.round(transform.height));
  const g = gcd(w, h);
  return `${w / g}:${h / g}`;
}

/** e.g. `16:9 · WebP` (DAT) or `16:9 · JPG · 2.1 MB` (original file). */
export function thumbCaption(input: {
  aspect?: string | null;
  format?: string | null;
  fileType?: string | null;
  fileSize?: number;
}): string | undefined {
  const parts: string[] = [];
  if (input.aspect) parts.push(input.aspect);
  const type = formatFileType(input.format) ?? formatFileType(input.fileType);
  if (type) parts.push(type);
  const size = formatFileSize(input.fileSize);
  if (size) parts.push(size);
  return parts.length ? parts.join(" · ") : undefined;
}

export function moveAsset<T extends { id: string }>(list: T[], fromId: string, toId: string): T[] {
  const from = list.findIndex((item) => item.id === fromId);
  const to = list.findIndex((item) => item.id === toId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function bynderMediaUrl(portalUrl: string, asset: Pick<ParsedBynderAsset, "id" | "databaseId">): string {
  const mediaId = asset.databaseId ?? asset.id;
  const host = portalUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return `https://${host}/media/?mediaId=${encodeURIComponent(mediaId)}`;
}

export function formatFileSize(bytes?: number): string | undefined {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return undefined;
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
