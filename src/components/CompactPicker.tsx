import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { bynderMediaUrl, moveAsset, type AssetListThumbs, type ListThumb } from "../lib/bynder/assetUi";
import {
  compactAssetIds,
  documentThumbnailUrl,
  isDocumentAsset,
  isImageAsset,
  isManualUrlAsset,
  isVideoAsset,
  supportsSeparateMobileAsset,
  parseBynderAssets,
  stripBynderDownloadParam,
  withBynderDownloadParam,
} from "../lib/bynder/parseAsset";
import { selectedAssetsForPicker } from "../lib/bynder/preselect";
import { ImageSpinner } from "./ImageSpinner";
import { InfoTooltip } from "./InfoTooltip";
import { MANUAL_URL_LIMITATIONS } from "./ManualUrlDialog";
import { isPickerReady, isPickerResult, PICKER_INIT } from "../lib/picker/protocol";
import { appHref } from "../lib/appBase";
import type { CompactViewConfig, ParsedBynderAsset, ViewportKind } from "../lib/types";
import "./CompactPicker.css";

function thumbScaleStyle(desktop?: ListThumb, mobile?: ListThumb): CSSProperties | undefined {
  const dw = desktop?.aspectW;
  const dh = desktop?.aspectH;
  if (!dw || !dh) return undefined;
  return {
    ["--desk-crop-w" as string]: String(dw),
    ["--desk-crop-h" as string]: String(dh),
    ["--mob-crop-w" as string]: String(mobile?.aspectW || dw),
    ["--mob-crop-h" as string]: String(mobile?.aspectH || dh),
  };
}

interface CompactPickerProps {
  compact: CompactViewConfig;
  portalUrl: string;
  assets: ParsedBynderAsset[];
  thumbs?: Record<string, AssetListThumbs>;
  focusedId?: string;
  activeViewport?: ViewportKind;
  onFocus: (id: string, viewport?: ViewportKind) => void;
  onSelect: (assets: unknown[], additionalInfo?: unknown) => void;
  onRemove: (id: string) => void;
  /** Drop the separate mobile file and go back to the desktop asset. */
  onRemoveMobile?: (id: string) => void;
  onReorder: (ids: string[]) => void;
  desktopMobileMode?: boolean;
  /** Row ids whose mobile thumb is a separate Bynder file (or an empty chooser). */
  separateMobileIds?: string[];
  /** Row ids whose desktop and mobile asset, crop, and focal point are the same. */
  linkedIds?: string[];
  /** Separate mobile slots that do not have a file yet. */
  emptyMobileIds?: string[];
  /** Bump `nonce` to open Compact View for that row's mobile file only. */
  mobilePickRequest?: { id: string; nonce: number };
  /** Bump `nonce` to replace that row's desktop file. */
  desktopPickRequest?: { id: string; nonce: number };
  onSelectMobile?: (id: string, assets: unknown[], additionalInfo?: unknown) => void;
  /** Replace one row's desktop file. The row's mobile file stays. */
  onReplaceDesktop?: (id: string, assets: unknown[], additionalInfo?: unknown) => void;
  /** Separate mobile files keyed by the desktop row id. */
  mobileFiles?: Record<string, { id: string; name?: string; type?: string; sourceUrl?: string }>;
  /**
   * Delivery URLs for the copy action under each thumb. Images use the largest DAT
   * step; videos use `webImage.url`. Keyed by desktop asset id.
   */
  deliveryUrls?: Record<string, { desktop?: string; mobile?: string }>;
  /** Open the quiet “Add by URL” dialog for a new row. */
  onAddByUrl?: () => void;
  /**
   * Quiet “Add by URL” for an empty mobile slot. Primary mobile choose always
   * opens Bynder; this stays easy to miss, like desktop Add by URL.
   */
  onSelectMobileUrl?: (id: string) => void;
  /** Replace the desktop file URL on a URL-sourced row. */
  onReplaceDesktopUrl?: (id: string) => void;
  /** Copy one saved asset row (field value) to the clipboard / field bridge. */
  onCopyValue?: (id: string) => void | Promise<void>;
  /** Paste a copied asset value into this field. */
  onPasteValue?: () => Promise<"pasted" | "empty" | "invalid" | "filtered">;
  /** Additional-field columns shown in the asset list (`showInSummary`). */
  summaryColumns?: { property: string; label: string }[];
  /** Display text per asset id → property for summary columns. */
  summaryCells?: Record<string, Record<string, string>>;
}

function ThumbImage({
  src,
  fallback,
  objectPosition,
  mirror = false,
  fit,
  letterbox,
}: {
  src: string;
  fallback: string;
  objectPosition: string;
  mirror?: boolean;
  /** Fit preview: DAT extend URL uses fill; CSS fallback uses contain. */
  fit?: "dat" | "css";
  letterbox?: string;
}) {
  const [shown, setShown] = useState(src);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const imgRef = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const [fitMode, setFitMode] = useState(fit);

  useEffect(() => {
    if (src === shownRef.current) return undefined;
    const timer = window.setTimeout(() => setShown(src), 280);
    return () => window.clearTimeout(timer);
  }, [src]);

  useEffect(() => {
    setFailed(false);
    setFitMode(fit);
  }, [shown, fit]);

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !shown || !img.complete || img.naturalWidth <= 0) return;
    setLoadedSrc(shown);
  }, [shown]);

  const loading = Boolean(shown) && loadedSrc !== shown && !failed;

  if (!shown || failed) {
    return <span className="asset-thumb-empty" aria-hidden />;
  }

  return (
    <>
      {loading ? <ImageSpinner /> : null}
      <img
        ref={imgRef}
        src={shown}
        alt=""
        draggable={false}
        className={[loading ? "is-loading" : "", fitMode ? "is-fit" : ""].filter(Boolean).join(" ") || undefined}
        style={{
          objectPosition,
          ...(fitMode === "dat" ? { objectFit: "fill" as const } : {}),
          ...(fitMode === "css"
            ? { objectFit: "contain" as const, ...(letterbox ? { background: letterbox } : {}) }
            : {}),
          ...(mirror ? { transform: "scaleX(-1)" } : {}),
        }}
        onLoad={() => {
          setLoadedSrc(shown);
          setFailed(false);
        }}
        onError={(event) => {
          if (fallback && fallback !== shown && event.currentTarget.src !== fallback) {
            event.currentTarget.src = fallback;
            setShown(fallback);
            if (fitMode === "dat") setFitMode("css");
            return;
          }
          setFailed(true);
        }}
      />
    </>
  );
}

export function AssetToolbar({
  previewUrl,
  bynderUrl,
  copyUrl,
  changeLabel,
  removeLabel,
  onChange,
  onRemove,
  onCopyValue,
}: {
  previewUrl?: string;
  bynderUrl?: string;
  /** Transformed Bynder URL. The copy icon is omitted when this is undefined. */
  copyUrl?: string;
  changeLabel: string;
  removeLabel: string;
  onChange: () => void;
  onRemove: () => void;
  /** Copy the saved asset value for Paste into another Bynder field. */
  onCopyValue?: () => void | Promise<void>;
}) {
  return (
    <span className="asset-toolbar">
      <AssetIconSet
        previewUrl={previewUrl}
        bynderUrl={bynderUrl}
        copyUrl={copyUrl}
        changeLabel={changeLabel}
        onChange={onChange}
        onCopyValue={onCopyValue}
      />
      <IconButton label={removeLabel} danger onClick={onRemove}>
        <MinusIcon />
      </IconButton>
    </span>
  );
}

function documentCopyLinks(asset: ParsedBynderAsset): { label: string; url: string }[] {
  const view = asset.sourceUrl ? stripBynderDownloadParam(asset.sourceUrl) : "";
  const thumb =
    asset.thumbnail ||
    documentThumbnailUrl({ sourceUrl: asset.sourceUrl, url: asset.sourceUrl, name: asset.name }) ||
    "";
  return [
    { label: "Thumbnail", url: thumb },
    { label: "Browser link", url: view },
    { label: "Direct download", url: view ? withBynderDownloadParam(view) : "" },
  ].filter((item) => item.url);
}

function useCopyToast() {
  const [status, setStatus] = useState<"off" | "on" | "fading">("off");
  const fadeTimer = useRef(0);
  const clearTimer = useRef(0);

  useEffect(() => {
    return () => {
      window.clearTimeout(fadeTimer.current);
      window.clearTimeout(clearTimer.current);
    };
  }, []);

  const flash = () => {
    window.clearTimeout(fadeTimer.current);
    window.clearTimeout(clearTimer.current);
    setStatus("on");
    fadeTimer.current = window.setTimeout(() => setStatus("fading"), 1200);
    clearTimer.current = window.setTimeout(() => setStatus("off"), 1600);
  };

  const toast =
    status !== "off" ? (
      <span className={status === "fading" ? "copy-toast is-fading" : "copy-toast"} aria-live="polite">
        Copied
      </span>
    ) : null;

  return { flash, toast };
}

function CopyMenu({ links }: { links: { label: string; url: string }[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const { flash, toast } = useCopyToast();
  const available = links.filter((item) => item.url);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!available.length) return null;
  return (
    <span className={open ? "copy-menu is-open" : "copy-menu"} ref={rootRef}>
      <IconButton label="Copy a document URL" onClick={() => setOpen((current) => !current)}>
        <CopyIcon />
      </IconButton>
      {open ? (
        <span className="copy-menu-panel" role="menu">
          {available.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                void navigator.clipboard.writeText(item.url).then(
                  () => {
                    flash();
                    setOpen(false);
                  },
                  () => undefined
                );
              }}
            >
              {item.label}
            </button>
          ))}
        </span>
      ) : null}
      {toast}
    </span>
  );
}

function AssetIconSet({
  previewUrl,
  bynderUrl,
  copyUrl,
  copyLinks,
  changeLabel,
  onChange,
  onCopyValue,
}: {
  previewUrl?: string;
  bynderUrl?: string;
  copyUrl?: string;
  copyLinks?: { label: string; url: string }[];
  changeLabel: string;
  onChange: () => void;
  onCopyValue?: () => void | Promise<void>;
}) {
  const { flash, toast } = useCopyToast();

  return (
    <span className="asset-icon-set">
      <IconButton
        label={copyUrl ? "Preview transformed image" : "Preview"}
        onClick={() => {
          if (previewUrl) window.open(previewUrl, "_blank", "noopener");
        }}
      >
        <EyeIcon />
      </IconButton>
      <IconButton
        label="Open in Bynder"
        onClick={() => {
          if (bynderUrl) window.open(bynderUrl, "_blank", "noopener");
        }}
      >
        <ExternalIcon />
      </IconButton>
      {copyLinks?.length ? <CopyMenu links={copyLinks} /> : null}
      {copyUrl !== undefined ? (
        <IconButton
          label="Copy URL of the transformed Bynder asset."
          disabled={!copyUrl}
          onClick={() => {
            if (!copyUrl) return;
            void navigator.clipboard.writeText(copyUrl).then(
              () => flash(),
              () => undefined
            );
          }}
        >
          <CopyIcon />
        </IconButton>
      ) : null}
      {onCopyValue ? (
        <IconButton
          label="Copy asset value to paste into another Bynder field."
          onClick={() => {
            void Promise.resolve(onCopyValue()).then(
              () => flash(),
              () => undefined
            );
          }}
        >
          <CopyValueIcon />
        </IconButton>
      ) : null}
      <IconButton label={changeLabel} onClick={onChange}>
        <SwapIcon />
      </IconButton>
      {toast}
    </span>
  );
}

function ThumbCaption({ caption, children }: { caption?: string; children: ReactNode }) {
  return (
    <figcaption className="asset-caption" title={caption || undefined}>
      <span className="asset-caption-text">{caption}</span>
      <span className="asset-caption-actions">{children}</span>
    </figcaption>
  );
}

function IconButton({
  label,
  onClick,
  danger,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={danger ? "thumb-action is-danger" : "thumb-action"}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!disabled) onClick();
      }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {children}
    </button>
  );
}

export function CompactPicker({
  compact,
  portalUrl,
  assets,
  thumbs,
  focusedId,
  activeViewport = "desktop",
  onFocus,
  onSelect,
  onRemove,
  onRemoveMobile,
  onReorder,
  desktopMobileMode = true,
  separateMobileIds,
  linkedIds,
  emptyMobileIds,
  mobilePickRequest,
  desktopPickRequest,
  onSelectMobile,
  onReplaceDesktop,
  onAddByUrl,
  onSelectMobileUrl,
  onReplaceDesktopUrl,
  onCopyValue,
  onPasteValue,
  mobileFiles,
  deliveryUrls,
  summaryColumns = [],
  summaryCells,
}: CompactPickerProps) {
  const [openError, setOpenError] = useState<string>();
  const [blockedMessage, setBlockedMessage] = useState<string>();
  const [confirm, setConfirm] = useState<{ message: string; confirmLabel: string; action: () => void }>();
  const [dragId, setDragId] = useState<string>();
  const [ordered, setOrdered] = useState(assets);
  const [valueFeedback, setValueFeedback] = useState<"pasted" | null>(null);
  const [pasteError, setPasteError] = useState<"empty" | "invalid" | "filtered" | null>(null);
  const valueFeedbackTimer = useRef(0);
  const popupRef = useRef<Window | null>(null);
  const orderedRef = useRef(ordered);
  const itemRefs = useRef(new Map<string, HTMLLIElement>());
  const listRef = useRef<HTMLUListElement>(null);
  const firstRectsRef = useRef<Map<string, DOMRect>>(new Map());
  orderedRef.current = ordered;

  const captureRects = () => {
    const rects = new Map<string, DOMRect>();
    itemRefs.current.forEach((el, id) => rects.set(id, el.getBoundingClientRect()));
    firstRectsRef.current = rects;
  };

  useLayoutEffect(() => {
    const first = firstRectsRef.current;
    if (!first.size) return;
    firstRectsRef.current = new Map();
    playFlip(itemRefs.current, first, dragId);
  }, [ordered, dragId]);

  useEffect(() => {
    if (dragId) return;
    setOrdered(assets);
  }, [assets, dragId]);

  useEffect(() => {
    return () => {
      popupRef.current?.close();
      window.clearTimeout(valueFeedbackTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!pasteError) return undefined;
    const clear = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".paste-feedback, .info-tooltip-panel")) return;
      setPasteError(null);
    };
    // Next click elsewhere dismisses; skip the paste click that just set the error.
    const timer = window.setTimeout(() => {
      document.addEventListener("pointerdown", clear, true);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", clear, true);
    };
  }, [pasteError]);

  const flashPasted = () => {
    window.clearTimeout(valueFeedbackTimer.current);
    setPasteError(null);
    setValueFeedback("pasted");
    valueFeedbackTimer.current = window.setTimeout(() => setValueFeedback(null), 1600);
  };

  const runPasteValue = () => {
    if (!onPasteValue) return;
    void onPasteValue().then((status) => {
      if (status === "pasted") flashPasted();
      else {
        window.clearTimeout(valueFeedbackTimer.current);
        setValueFeedback(null);
        setPasteError(status);
      }
    });
  };

  const pasteErrorCopy =
    pasteError === "empty"
      ? {
          label: "Nothing copied",
          detail:
            "Use the {} Copy value action on an asset in another Bynder field first. That stores the full asset (crop, mobile pair, alt, and so on) for Paste value. Copy URL only copies a delivery link and cannot be pasted here.",
        }
      : pasteError === "filtered"
        ? {
            label: "No matching asset type",
            detail:
              "The copied asset’s type is not allowed on this field. Check this field’s Compact View type filters (image, video, document). Copy an asset of an allowed type, or paste into a field that accepts that type.",
          }
        : pasteError === "invalid"
          ? {
              label: "Not a Bynder field value",
              detail:
                "The clipboard does not contain a Bynder asset field value. Use {} Copy value on a row in another Bynder field — not Copy URL, and not other text or links.",
            }
          : null;

  const urlPasteActions =
    onAddByUrl || onPasteValue ? (
      <div className="asset-add-url is-trailing">
        {onAddByUrl ? (
          <>
            <span className="asset-add-url-lead">Or add by </span>
            <button type="button" className="asset-add-url-btn" onClick={onAddByUrl}>
              URL
            </button>
            <InfoTooltip>{MANUAL_URL_LIMITATIONS}</InfoTooltip>
          </>
        ) : null}
        {onPasteValue ? (
          <>
            {onAddByUrl ? <span className="asset-add-url-lead"> · </span> : null}
            <button type="button" className="asset-add-url-btn" onClick={runPasteValue}>
              Paste value
            </button>
          </>
        ) : null}
        {valueFeedback === "pasted" ? (
          <span className="copy-feedback" aria-live="polite">
            Pasted
          </span>
        ) : null}
        {pasteErrorCopy ? (
          <span className="paste-feedback is-error" aria-live="polite">
            {pasteErrorCopy.label}
            <InfoTooltip>{pasteErrorCopy.detail}</InfoTooltip>
          </span>
        ) : null}
      </div>
    ) : null;

  const rowIdAtClientY = (clientY: number): string | undefined => {
    const list = listRef.current;
    if (!list) return undefined;
    const listTop = list.getBoundingClientRect().top;
    const rows = orderedRef.current;
    for (const row of rows) {
      const el = itemRefs.current.get(row.id);
      if (!el) continue;
      const top = listTop + el.offsetTop - list.scrollTop;
      if (clientY < top + el.offsetHeight / 2) return row.id;
    }
    return rows[rows.length - 1]?.id;
  };

  const onListDragOver = (event: DragEvent) => {
    event.preventDefault();
    if (!dragId) return;
    const targetId = rowIdAtClientY(event.clientY);
    if (!targetId || targetId === dragId) return;
    const next = moveAsset(orderedRef.current, dragId, targetId);
    if (next === orderedRef.current) return;
    captureRects();
    setOrdered(next);
  };

  const beginReorder = (event: DragEvent, id: string) => {
    setDragId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  };

  const endReorder = () => {
    commitReorder(orderedRef.current);
    setDragId(undefined);
  };

  const openPicker = (mobileForId?: string, replaceDesktopId?: string) => {
    setOpenError(undefined);

    const id = crypto.randomUUID();
    const url = appHref(
      `picker.html?id=${encodeURIComponent(id)}&opener=${encodeURIComponent(window.location.origin)}`
    );
    const popupOrigin = new URL(url).origin;
    const width = 1280;
    const height = 860;
    const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
    const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);

    const pickingOne = Boolean(mobileForId || replaceDesktopId);
    const desktopForMobile = mobileForId ? assets.find((asset) => asset.id === mobileForId) : undefined;
    if (mobileForId && !supportsSeparateMobileAsset(desktopForMobile)) return;
    const compactPayload = pickingOne ? { ...compact, mode: "SingleSelect" as const, maxLimit: 1 } : { ...compact };
    if (mobileForId) {
      const mobileType = isVideoAsset(desktopForMobile) ? "VIDEO" : "IMAGE";
      compactPayload.assetTypes = [mobileType];
      compactPayload.assetFilter = {
        ...(compactPayload.assetFilter ?? {}),
        showToolbar: compactPayload.assetFilter?.showToolbar ?? true,
        predefinedAssetType: [mobileType],
      };
    }
    const mobileFile = mobileForId ? mobileFiles?.[mobileForId] : undefined;
    const source = replaceDesktopId
      ? assets.filter((asset) => asset.id === replaceDesktopId)
      : mobileFile
        ? [{ id: mobileFile.id, name: mobileFile.name, type: mobileFile.type, sourceUrl: mobileFile.sourceUrl ?? "" }]
        : assets;
    const selectedAssets = selectedAssetsForPicker(compactAssetIds(source), compactPayload.mode);
    console.info("[bynder-picker] opening Compact View with raw media ids", selectedAssets);
    const sendInit = (target: Window) => {
      target.postMessage(
        {
          type: PICKER_INIT,
          id,
          payload: {
            portalUrl,
            compact: compactPayload,
            selectedAssets,
          },
        },
        popupOrigin
      );
    };

    let popup: Window | null = null;
    let closedTimer = 0;
    let initTimer = 0;

    const cleanup = () => {
      window.clearInterval(closedTimer);
      window.clearInterval(initTimer);
      window.removeEventListener("message", onMessage);
      if (popupRef.current === popup) popupRef.current = null;
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== popup || event.origin !== popupOrigin) return;
      const data = event.data;
      if (isPickerReady(data, id)) {
        if (popup && !popup.closed) sendInit(popup);
        window.clearInterval(initTimer);
        return;
      }
      if (!isPickerResult(data, id)) return;
      cleanup();
      if (data.ok && data.assets.length) {
        console.info(
          "[bynder-picker] Compact View confirm ids",
          data.assets.map((raw) => {
            const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
            return { id: record.id, databaseId: record.databaseId };
          })
        );
        if (mobileForId && onSelectMobile) {
          const chosen = parseBynderAssets(data.assets)[0];
          const desktop = assets.find((asset) => asset.id === mobileForId);
          const expectVideo = isVideoAsset(desktop);
          const expectDocument = isDocumentAsset(desktop);
          const ok = expectVideo
            ? isVideoAsset(chosen)
            : expectDocument
              ? isDocumentAsset(chosen)
              : isImageAsset(chosen);
          if (!chosen || !ok) {
            const label = expectVideo
              ? chosen && isImageAsset(chosen)
                ? "this file is an image. Pick a video for mobile."
                : "this file is not a video."
              : expectDocument
                ? "this file is not a document. Pick a document for mobile."
                : chosen && isDocumentAsset(chosen)
                  ? "this file is a PDF or other document."
                  : chosen && isVideoAsset(chosen)
                    ? "this file is a video. Pick an image for mobile."
                    : "this file is not an image.";
            setBlockedMessage(label);
            return;
          }
          onSelectMobile(mobileForId, data.assets, data.additionalInfo);
        }
        else if (replaceDesktopId && onReplaceDesktop) onReplaceDesktop(replaceDesktopId, data.assets, data.additionalInfo);
        else onSelect(data.assets, data.additionalInfo);
      }
    };

    window.addEventListener("message", onMessage);
    popupRef.current?.close();
    popup = window.open(
      url,
      `bynder-compact-picker-${id}`,
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`
    );
    if (!popup) {
      window.removeEventListener("message", onMessage);
      setOpenError("Allow popups for this site to open the Bynder picker.");
      return;
    }
    popupRef.current = popup;
    sendInit(popup);
    initTimer = window.setInterval(() => {
      if (!popup || popup.closed) {
        cleanup();
        return;
      }
      sendInit(popup);
    }, 250);
    closedTimer = window.setInterval(() => {
      if (popup?.closed) cleanup();
    }, 400);
  };

  const confirmRemove = (message: string, action: () => void, confirmLabel = "Remove") => {
    setConfirm({ message, confirmLabel, action });
  };

  const mobilePickNonce = mobilePickRequest?.nonce ?? 0;
  const seenMobilePick = useRef(0);
  useEffect(() => {
    if (!mobilePickRequest || mobilePickNonce === seenMobilePick.current) return;
    seenMobilePick.current = mobilePickNonce;
    openPicker(mobilePickRequest.id);
  }, [mobilePickNonce, mobilePickRequest]);

  const desktopPickNonce = desktopPickRequest?.nonce ?? 0;
  const seenDesktopPick = useRef(0);
  useEffect(() => {
    if (!desktopPickRequest || desktopPickNonce === seenDesktopPick.current) return;
    seenDesktopPick.current = desktopPickNonce;
    openPicker(undefined, desktopPickRequest.id);
  }, [desktopPickNonce, desktopPickRequest]);

  const commitReorder = (next: ParsedBynderAsset[]) => {
    setOrdered(next);
    const ids = next.map((item) => item.id);
    if (ids.join() === assets.map((item) => item.id).join()) return;
    onReorder(ids);
  };

  const countLabel = `${ordered.length} Asset${ordered.length === 1 ? "" : "s"}`;
  const maxAssets = compact.maxLimit ?? 1;
  const canPickMultiple = maxAssets > 1;
  const roomForAnother = canPickMultiple && ordered.length > 0 && ordered.length < maxAssets;
  const assetWord = canPickMultiple ? "Asset(s)" : "Asset";
  const reselectLabel = `Change ${assetWord}`;
  const canReorder = ordered.length > 1;
  const hasMobilePairable = ordered.some((asset) => supportsSeparateMobileAsset(asset));
  const acceptsMobilePairable =
    compact.assetTypes.includes("IMAGE") || compact.assetTypes.includes("VIDEO");
  const showMobileColumn =
    desktopMobileMode && (hasMobilePairable || (ordered.length === 0 && acceptsMobilePairable));
  const hasSplitAssets = ordered.some((asset) => {
    if (!separateMobileIds?.includes(asset.id) || emptyMobileIds?.includes(asset.id)) return false;
    return Boolean(mobileFiles?.[asset.id]);
  });
  const boardClass = [
    "compact-board",
    canReorder ? "is-multi" : "",
    showMobileColumn ? "" : "is-single-viewport",
    hasSplitAssets ? "has-split-actions" : "",
    summaryColumns.length ? "has-summary" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const boardStyle =
    summaryColumns.length > 0
      ? ({
          ["--summary-track" as string]: summaryColumns.map(() => "minmax(72px, 0.55fr)").join(" "),
        } as CSSProperties)
      : undefined;

  return (
    <div className="compact-picker">
      <div className={boardClass} style={boardStyle}>
        <div className="compact-board-title">{countLabel}</div>
        <div className="asset-list-head">
          {canReorder ? <span className="asset-grab is-spacer" aria-hidden /> : null}
          {showMobileColumn ? (
            <>
              <span className="asset-col-desktop">Desktop</span>
              <span className="asset-col-mobile">Mobile</span>
            </>
          ) : (
            <span className="asset-col-desktop">Thumbnail</span>
          )}
          <span className="asset-col-name">Name</span>
          <span className="asset-col-type">Type</span>
          {summaryColumns.map((column) => (
            <span key={column.property} className="asset-col-summary" title={column.label}>
              {column.label}
            </span>
          ))}
          <span className="asset-col-actions">Actions</span>
        </div>
        <ul
          className="compact-assets"
          ref={listRef}
          onDragOver={onListDragOver}
          onDrop={(event) => {
            event.preventDefault();
            setDragId(undefined);
          }}
        >
          {ordered.length === 0 ? (
            <li className="is-empty">
              <button type="button" className="asset-choose" onClick={() => openPicker()}>
                <span className="asset-choose-icon" aria-hidden>
                  +
                </span>
                {`Choose ${assetWord}`}
              </button>
              {urlPasteActions}
            </li>
          ) : (
          ordered.map((asset) => {
              const focused = asset.id === focusedId;
              const typeLabel = formatAssetType(asset.type);
              const pair = thumbs?.[asset.id];
              const desktopThumb = pair?.desktop;
              const mobileThumb = pair?.mobile;
              const video = isVideoAsset(asset);
              const document = isDocumentAsset(asset);
              const manual = isManualUrlAsset(asset);
              const selectable = !document || manual;
              const rowFocused = focused && selectable;
              const showMobile = showMobileColumn && supportsSeparateMobileAsset(asset);
              const mobileAssetUnsupported = showMobileColumn && document && !manual;
              const separateMobile = Boolean(separateMobileIds?.includes(asset.id));
              const linked = Boolean(showMobile && !separateMobile && linkedIds?.includes(asset.id));
              const emptyMobile = Boolean(emptyMobileIds?.includes(asset.id));
              const mobileFile = mobileFiles?.[asset.id];
              const pairActions = Boolean(separateMobile && !emptyMobile && mobileFile);
              const desktopName = asset.name ?? (manual ? "Linked file" : "Bynder image");
              const mobileName = mobileFile?.name || mobileFile?.id || "Mobile image";
              const openBynderUrl = manual ? undefined : bynderMediaUrl(portalUrl, asset);
              const thumbMark = manual ? (
                <span className="asset-dat-warn is-url" title="Linked by URL — no Bynder crop or profiles">
                  URL
                </span>
              ) : video ? (
                <span className="asset-dat-warn is-video" title="Bynder video asset">
                  Video
                </span>
              ) : document ? (
                <span className="asset-dat-warn is-document" title="Bynder document asset">
                  Document
                </span>
              ) : !asset.transformBaseUrl ? (
                <span className="asset-dat-warn" title="This image is not DAT capable">
                  No DAT
                </span>
              ) : null;
              return (
                <li
                  key={asset.id}
                  ref={(el) => {
                    if (el) itemRefs.current.set(asset.id, el);
                    else itemRefs.current.delete(asset.id);
                  }}
                  className={[
                    focused && selectable ? "is-focused" : "",
                    selectable ? "" : "is-static",
                    document ? "is-document" : "",
                    dragId === asset.id ? "is-dragging" : "",
                    dragId && dragId !== asset.id ? "is-droppable" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={thumbScaleStyle(desktopThumb, mobileThumb)}
                  title={asset.name ?? "Bynder image"}
                >
                  {canReorder ? (
                  <span
                    className="asset-grab"
                    title="Reorder"
                    aria-label="Reorder"
                    draggable
                    onDragStart={(event) => beginReorder(event, asset.id)}
                    onDragEnd={endReorder}
                  >
                    <GripIcon />
                  </span>
                  ) : null}
                  <figure className="asset-preview is-desktop">
                    <span
                      className={[
                        "asset-thumb",
                        desktopThumb?.fit ? "is-fit" : "",
                        rowFocused && (!showMobile || activeViewport === "desktop") ? "is-active" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={desktopThumb?.letterbox ? { background: desktopThumb.letterbox } : undefined}
                      role={selectable ? "button" : undefined}
                      tabIndex={selectable ? 0 : undefined}
                      aria-pressed={selectable ? rowFocused && (!showMobile || activeViewport === "desktop") : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!selectable) return;
                        onFocus(asset.id, showMobile ? "desktop" : undefined);
                      }}
                      onKeyDown={(event) => {
                        if (!selectable) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onFocus(asset.id, showMobile ? "desktop" : undefined);
                        }
                      }}
                    >
                      {document ? (
                        <DocumentThumb
                          src={
                            asset.thumbnail ||
                            documentThumbnailUrl({ sourceUrl: asset.sourceUrl, url: asset.sourceUrl, name: asset.name })
                          }
                        />
                      ) : (
                        <ThumbImage
                          src={desktopThumb?.url ?? asset.sourceUrl}
                          fallback={asset.sourceUrl}
                          objectPosition={desktopThumb?.objectPosition ?? "50% 50%"}
                          mirror={desktopThumb?.mirror}
                          fit={desktopThumb?.fit}
                          letterbox={desktopThumb?.letterbox}
                        />
                      )}
                      {thumbMark}
                    </span>
                    {linked ? (
                      <span className="thumb-link" title="Identical to desktop">
                        <HorizontalLinkIcon />
                      </span>
                    ) : null}
                    <ThumbCaption caption={desktopThumb?.caption}>
                      {selectable ? (
                        <IconButton
                          label={
                            showMobile
                              ? video
                                ? "Edit desktop video"
                                : "Edit desktop crop"
                              : "Edit"
                          }
                          onClick={() => onFocus(asset.id, showMobile ? "desktop" : undefined)}
                        >
                          <EditIcon />
                        </IconButton>
                      ) : null}
                      <AssetIconSet
                        previewUrl={deliveryUrls?.[asset.id]?.desktop || asset.sourceUrl}
                        bynderUrl={openBynderUrl}
                        copyUrl={document && !manual ? undefined : deliveryUrls?.[asset.id]?.desktop ?? asset.sourceUrl ?? ""}
                        copyLinks={document && !manual ? documentCopyLinks(asset) : undefined}
                        changeLabel={pairActions ? "Change desktop asset" : reselectLabel}
                        onChange={() => {
                          if (manual && onReplaceDesktopUrl) onReplaceDesktopUrl(asset.id);
                          else if (pairActions) openPicker(undefined, asset.id);
                          else openPicker();
                        }}
                        onCopyValue={onCopyValue ? () => onCopyValue(asset.id) : undefined}
                      />
                      <IconButton
                        label={pairActions ? "Remove desktop and mobile assets" : "Remove"}
                        danger
                        onClick={() =>
                          pairActions
                            ? confirmRemove(
                                "This will remove both the desktop and mobile asset. Are you sure you want to remove both?",
                                () => onRemove(asset.id),
                                "Remove Both"
                              )
                            : confirmRemove("Are you sure you want to remove this asset?", () => onRemove(asset.id))
                        }
                      >
                        <MinusIcon />
                      </IconButton>
                    </ThumbCaption>
                  </figure>
                  {showMobile && emptyMobile ? (
                    <div className="asset-preview is-mobile mobile-choose-wrap">
                      <button
                        type="button"
                        className="mobile-choose"
                        onClick={(event) => {
                          event.stopPropagation();
                          openPicker(asset.id);
                        }}
                      >
                        {video
                          ? "Choose mobile video"
                          : document
                            ? "Choose mobile document"
                            : "Choose mobile image"}
                      </button>
                      {onSelectMobileUrl ? (
                        <div className="asset-add-url is-trailing">
                          <span className="asset-add-url-lead">Or add by </span>
                          <button
                            type="button"
                            className="asset-add-url-btn"
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectMobileUrl(asset.id);
                            }}
                          >
                            URL
                          </button>
                          <InfoTooltip>{MANUAL_URL_LIMITATIONS}</InfoTooltip>
                        </div>
                      ) : null}
                    </div>
                  ) : showMobile ? (
                  <figure className={`asset-preview is-mobile${linked ? " is-same" : ""}`}>
                    <span
                      className={[
                        "asset-thumb",
                        mobileThumb?.fit ? "is-fit" : "",
                        linked ? "is-same" : "",
                        focused && activeViewport === "mobile" ? "is-active" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={mobileThumb?.letterbox ? { background: mobileThumb.letterbox } : undefined}
                      role={selectable ? "button" : undefined}
                      tabIndex={selectable ? 0 : undefined}
                      aria-pressed={selectable ? focused && activeViewport === "mobile" : undefined}
                      title={linked ? "Identical to desktop" : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        onFocus(asset.id, "mobile");
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onFocus(asset.id, "mobile");
                        }
                      }}
                    >
                      {isDocumentAsset(mobileFile) ? (
                        <DocumentThumb
                          src={documentThumbnailUrl({ sourceUrl: mobileFile?.sourceUrl, name: mobileFile?.name })}
                        />
                      ) : (
                        <ThumbImage
                          src={mobileThumb?.url ?? asset.sourceUrl}
                          fallback={asset.sourceUrl}
                          objectPosition={mobileThumb?.objectPosition ?? "50% 50%"}
                          mirror={mobileThumb?.mirror}
                          fit={mobileThumb?.fit}
                          letterbox={mobileThumb?.letterbox}
                        />
                      )}
                      {linked ? (
                        <span className="asset-same-label" aria-hidden>
                          Identical to desktop
                        </span>
                      ) : null}
                      {thumbMark}
                    </span>
                    <ThumbCaption caption={mobileThumb?.caption}>
                      <IconButton
                        label={manual || video ? "Edit mobile settings" : "Edit mobile crop"}
                        onClick={() => onFocus(asset.id, "mobile")}
                      >
                        <EditIcon />
                      </IconButton>
                      {separateMobile ? (
                        <>
                          <AssetIconSet
                            previewUrl={deliveryUrls?.[asset.id]?.mobile || mobileFile?.sourceUrl}
                            bynderUrl={
                              manual || !mobileFile ? undefined : bynderMediaUrl(portalUrl, { id: mobileFile.id })
                            }
                            copyUrl={deliveryUrls?.[asset.id]?.mobile ?? mobileFile?.sourceUrl ?? ""}
                            changeLabel="Change mobile asset"
                            onChange={() => {
                              openPicker(asset.id);
                            }}
                          />
                          <IconButton
                            label="Remove mobile asset (Use desktop for both.)"
                            danger
                            onClick={() =>
                              confirmRemove(
                                "Are you sure you want to remove the mobile asset? This will revert to using the same asset for both desktop and mobile.",
                                () => onRemoveMobile?.(asset.id)
                              )
                            }
                          >
                            <MinusIcon />
                          </IconButton>
                        </>
                      ) : (
                        <>
                          <AssetIconSet
                            previewUrl={deliveryUrls?.[asset.id]?.mobile || asset.sourceUrl}
                            bynderUrl={openBynderUrl}
                            copyUrl={deliveryUrls?.[asset.id]?.mobile ?? asset.sourceUrl ?? ""}
                            changeLabel="Use a different asset for mobile"
                            onChange={() => {
                              openPicker(asset.id);
                            }}
                          />
                        </>
                      )}
                    </ThumbCaption>
                  </figure>
                  ) : mobileAssetUnsupported ? (
                    <p className="asset-preview is-mobile asset-mobile-note">(Separate mobile asset not supported.)</p>
                  ) : showMobileColumn ? (
                    <span className="asset-preview is-mobile is-absent" aria-hidden />
                  ) : null}
                  {pairActions ? (
                    <span className="asset-name is-pair">
                      <span className="pair-line">
                        <span className="pair-label">Desktop:</span>
                        <span className="pair-value">{desktopName}</span>
                      </span>
                      <span className="pair-line">
                        <span className="pair-label">Mobile:</span>
                        <span className="pair-value">{mobileName}</span>
                      </span>
                    </span>
                  ) : (
                    <span className="asset-name">{desktopName}</span>
                  )}
                  <span className={pairActions ? "asset-type is-pair" : "asset-type"}>
                    {pairActions ? (
                      <>
                        <span className="pair-line">
                          <span className="pair-value">{typeLabel}</span>
                        </span>
                        <span className="pair-line">
                          <span className="pair-value">{formatAssetType(mobileFile?.type)}</span>
                        </span>
                      </>
                    ) : (
                      typeLabel
                    )}
                  </span>
                  {summaryColumns.map((column) => {
                    const text = summaryCells?.[asset.id]?.[column.property] ?? "";
                    return (
                      <span
                        key={column.property}
                        className="asset-summary"
                        title={text ? `${column.label}: ${text}` : column.label}
                      >
                        {text || "—"}
                      </span>
                    );
                  })}
                  <span className={pairActions ? "asset-row-actions is-pair" : "asset-row-actions"}>
                    {!showMobileColumn ? (
                      <>
                        {selectable ? (
                          <IconButton label="Edit" onClick={() => onFocus(asset.id)}>
                            <EditIcon />
                          </IconButton>
                        ) : null}
                        <AssetIconSet
                          previewUrl={deliveryUrls?.[asset.id]?.desktop || asset.sourceUrl}
                          bynderUrl={openBynderUrl}
                          copyUrl={document && !manual ? undefined : deliveryUrls?.[asset.id]?.desktop ?? asset.sourceUrl ?? ""}
                          copyLinks={document && !manual ? documentCopyLinks(asset) : undefined}
                          changeLabel={reselectLabel}
                          onChange={() => {
                            if (manual && onReplaceDesktopUrl) onReplaceDesktopUrl(asset.id);
                            else openPicker();
                          }}
                          onCopyValue={onCopyValue ? () => onCopyValue(asset.id) : undefined}
                        />
                        <IconButton
                          label="Remove"
                          danger
                          onClick={() =>
                            confirmRemove("Are you sure you want to remove this asset?", () => onRemove(asset.id))
                          }
                        >
                          <MinusIcon />
                        </IconButton>
                      </>
                    ) : pairActions ? (
                      <>
                        <span className="pair-line">
                          {selectable ? (
                            <IconButton
                              label={manual || video ? "Edit desktop settings" : "Edit desktop crop"}
                              onClick={() => onFocus(asset.id, "desktop")}
                            >
                              <EditIcon />
                            </IconButton>
                          ) : null}
                          <AssetIconSet
                            previewUrl={deliveryUrls?.[asset.id]?.desktop || asset.sourceUrl}
                            bynderUrl={openBynderUrl}
                            copyUrl={deliveryUrls?.[asset.id]?.desktop ?? asset.sourceUrl ?? ""}
                            changeLabel="Change desktop asset"
                            onChange={() => {
                              if (manual && onReplaceDesktopUrl) onReplaceDesktopUrl(asset.id);
                              else openPicker(undefined, asset.id);
                            }}
                            onCopyValue={onCopyValue ? () => onCopyValue(asset.id) : undefined}
                          />
                          <IconButton
                            label="Remove desktop and mobile assets"
                            danger
                            onClick={() =>
                              confirmRemove(
                                "This will remove both the desktop and mobile asset. Are you sure you want to remove both?",
                                () => onRemove(asset.id),
                                "Remove Both"
                              )
                            }
                          >
                            <MinusIcon />
                          </IconButton>
                        </span>
                        <span className="pair-line">
                          <IconButton
                            label={manual || video ? "Edit mobile settings" : "Edit mobile crop"}
                            onClick={() => onFocus(asset.id, "mobile")}
                          >
                            <EditIcon />
                          </IconButton>
                          <AssetIconSet
                            previewUrl={deliveryUrls?.[asset.id]?.mobile || mobileFile?.sourceUrl}
                            bynderUrl={
                              manual || !mobileFile ? undefined : bynderMediaUrl(portalUrl, { id: mobileFile.id })
                            }
                            copyUrl={deliveryUrls?.[asset.id]?.mobile ?? mobileFile?.sourceUrl ?? ""}
                            changeLabel="Change mobile asset"
                            onChange={() => {
                              openPicker(asset.id);
                            }}
                          />
                          <IconButton
                            label="Remove mobile asset (Use desktop for both.)"
                            danger
                            onClick={() =>
                              confirmRemove(
                                "Are you sure you want to remove the mobile asset? This will revert to using the same asset for both desktop and mobile.",
                                () => onRemoveMobile?.(asset.id)
                              )
                            }
                          >
                            <MinusIcon />
                          </IconButton>
                        </span>
                      </>
                    ) : (
                      <>
                        <IconButton
                          label={reselectLabel}
                          onClick={() => {
                            if (manual && onReplaceDesktopUrl) onReplaceDesktopUrl(asset.id);
                            else openPicker();
                          }}
                        >
                          <SwapIcon />
                        </IconButton>
                        {openBynderUrl ? (
                        <IconButton
                          label="Open in Bynder"
                          onClick={() => window.open(openBynderUrl, "_blank", "noopener")}
                        >
                          <ExternalIcon />
                        </IconButton>
                        ) : null}
                        <IconButton
                          label="Remove"
                          danger
                          onClick={() =>
                            confirmRemove("Are you sure you want to remove this asset?", () => onRemove(asset.id))
                          }
                        >
                          <MinusIcon />
                        </IconButton>
                      </>
                    )}
                  </span>
                </li>
              );
            }))}
          {roomForAnother ? (
            <li className="is-add">
              <button type="button" className="asset-choose" onClick={() => openPicker()}>
                <span className="asset-choose-icon" aria-hidden>
                  +
                </span>
                {`Add ${assetWord}`}
              </button>
              {urlPasteActions}
            </li>
          ) : null}
          </ul>
        </div>
      {canPickMultiple || (compact.minLimit ?? 0) > 0 ? (
        <p className="compact-limit-hint">
          {(compact.minLimit ?? 0) > 0 && (compact.minLimit ?? 0) === maxAssets
            ? `Select ${maxAssets} asset${maxAssets === 1 ? "" : "s"}`
            : (compact.minLimit ?? 0) > 0
              ? `At least ${compact.minLimit}, up to ${maxAssets} asset${maxAssets === 1 ? "" : "s"}`
              : `Up to ${maxAssets} asset${maxAssets === 1 ? "" : "s"}`}
        </p>
      ) : null}
      {openError ? <p className="compact-open-error">{openError}</p> : null}
      {blockedMessage ? (
        <div className="confirm-backdrop" role="presentation">
          <div
            className="confirm-dialog is-block"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="mobile-reject-title"
            aria-describedby="mobile-reject-message"
          >
            <h2 id="mobile-reject-title">This file cannot be the mobile asset</h2>
            <p id="mobile-reject-message">
              Because the desktop asset type is <b>image</b>, {blockedMessage} Bynder lists some PDFs under Images
              because they also have a JPG preview. <b>You must choose an image.</b>
            </p>
            <div className="confirm-actions">
              <button type="button" className="is-danger" autoFocus onClick={() => setBlockedMessage(undefined)}>
                OK
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {confirm ? (
        <div className="confirm-backdrop" role="presentation" onClick={() => setConfirm(undefined)}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-confirm-message"
            onClick={(event) => event.stopPropagation()}
          >
            <p id="remove-confirm-message">{confirm.message}</p>
            <div className="confirm-actions">
              <button type="button" onClick={() => setConfirm(undefined)}>
                Cancel
              </button>
              <button
                type="button"
                className="is-danger"
                onClick={() => {
                  const action = confirm.action;
                  setConfirm(undefined);
                  action();
                }}
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function formatAssetType(type?: string): string {
  if (!type) return "Image";
  const label = type.trim().toLowerCase();
  if (!label) return "Image";
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function HorizontalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
      <path
        d="M9 8H7.5a4 4 0 0 0 0 8H9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 8h1.5a4 4 0 0 1 0 8H15"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8 12h8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <circle cx="6" cy="4" r="1.2" fill="currentColor" />
      <circle cx="10" cy="4" r="1.2" fill="currentColor" />
      <circle cx="6" cy="8" r="1.2" fill="currentColor" />
      <circle cx="10" cy="8" r="1.2" fill="currentColor" />
      <circle cx="6" cy="12" r="1.2" fill="currentColor" />
      <circle cx="10" cy="12" r="1.2" fill="currentColor" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"
      />
      <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path fill="none" stroke="currentColor" strokeWidth="1.4" d="M6 3.5H3.5v9h9V10" />
      <path fill="none" stroke="currentColor" strokeWidth="1.4" d="M8.5 3.5H12.5V7.5M12.5 3.5 7 9" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <rect x="5.6" y="5.6" width="7" height="7" rx="1.1" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M10.4 5.6V4.2c0-.7-.5-1.2-1.2-1.2H4.2C3.5 3 3 3.5 3 4.2v5c0 .7.5 1.2 1.2 1.2h1.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** `{}` — copy the field asset JSON value (not a delivery URL). */
function CopyValueIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <text
        x="8"
        y="12"
        textAnchor="middle"
        fill="currentColor"
        fontSize="11"
        fontWeight="700"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
      >
        {"{}"}
      </text>
    </svg>
  );
}

function SwapIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path fill="none" stroke="currentColor" strokeWidth="1.4" d="M5 3.5 2.5 6 5 8.5M2.5 6h8" />
      <path fill="none" stroke="currentColor" strokeWidth="1.4" d="M11 7.5 13.5 10 11 12.5M13.5 10h-8" />
    </svg>
  );
}

function DocumentThumb({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="asset-doc-icon" title="Document">
        <DocumentIcon />
      </span>
    );
  }
  return <img className="is-page" src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
}

function DocumentIcon() {
  return (
    <svg viewBox="0 0 16 16" width="32" height="32" aria-hidden>
      <path
        d="M4.2 1.8h5.1L12.8 5v9.2H4.2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M9.2 1.8V5H12.8" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path stroke="currentColor" strokeWidth="1.2" d="M6 8.2h4.2M6 10.4h4.2" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path
        d="M10.6 3.2 12.8 5.4 6 12.2 3.3 12.7 3.8 10Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path stroke="currentColor" strokeWidth="1.4" d="M9.3 4.5 11.5 6.7" />
    </svg>
  );
}

function MinusIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path stroke="currentColor" strokeWidth="1.4" d="M5.2 8h5.6" />
    </svg>
  );
}

const FLIP_MS = 150;

function playFlip(
  nodes: Map<string, HTMLElement>,
  first: Map<string, DOMRect>,
  skipId?: string
) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const moving: HTMLElement[] = [];
  nodes.forEach((el, id) => {
    el.style.transition = "none";
    el.style.transform = "none";
    if (id === skipId) return;
    const origin = first.get(id);
    if (!origin) return;
    const last = el.getBoundingClientRect();
    const dx = origin.left - last.left;
    const dy = origin.top - last.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    moving.push(el);
  });
  if (!moving.length) return;

  requestAnimationFrame(() => {
    for (const el of moving) {
      el.style.transition = `transform ${FLIP_MS}ms ease-out`;
      el.style.transform = "translate(0px, 0px)";
      const clear = (event: TransitionEvent) => {
        if (event.propertyName !== "transform") return;
        el.style.transition = "";
        el.style.transform = "";
        el.removeEventListener("transitionend", clear);
      };
      el.addEventListener("transitionend", clear);
    }
  });
}
