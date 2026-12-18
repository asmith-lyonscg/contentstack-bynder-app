import { parseRenderProfiles } from "./profiles";
import type { AppInstallationConfig, RenderProfile } from "./types";

/** The part of the App SDK `stack` this module uses. `Stack.Asset` is typed `any` in the SDK. */
export interface AssetStackLike {
  Asset: (uid: string) => { fetch: () => Promise<unknown> };
}

export interface SharedProfilesResult {
  /** Profiles that parsed. Malformed entries are dropped and listed in `issues`. */
  profiles: Record<string, RenderProfile>;
  /** Problems to show. Empty when the asset loaded cleanly. */
  issues: string[];
  /** True when the asset could not be read at all, so `profiles` is empty. */
  failed: boolean;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Reads a Contentstack JSON asset holding render profiles. The asset's file is the same shape as
 * App Config `profiles`: an object keyed by profile name. Parsing is shared with the inline editor,
 * so duplicate keys and invalid aspect ratios are reported the same way.
 */
export async function loadSharedProfiles(stack: AssetStackLike | undefined, rawUid: string): Promise<SharedProfilesResult> {
  const uid = rawUid.trim();
  const fail = (text: string): SharedProfilesResult => ({ profiles: {}, issues: [text], failed: true });
  if (!uid) return fail("Enter the profiles asset UID.");
  if (!stack?.Asset) return fail("The Contentstack stack API is not available here, so the profiles asset cannot be read.");

  let asset: { url?: unknown } | undefined;
  try {
    const response = (await stack.Asset(uid).fetch()) as { asset?: unknown } | undefined;
    asset = (response?.asset ?? response) as { url?: unknown } | undefined;
  } catch (error) {
    return fail(`Could not read asset ${uid}: ${message(error)}. Check the UID and that this user can view it.`);
  }
  const url = typeof asset?.url === "string" ? asset.url : "";
  if (!url) return fail(`Asset ${uid} has no file URL. Upload the profiles JSON file to it.`);

  let text: string;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return fail(`Could not download asset ${uid} (HTTP ${response.status}). Check the file is uploaded and publicly downloadable.`);
    }
    text = await response.text();
  } catch (error) {
    return fail(`Could not download asset ${uid}: ${message(error)}. The browser may have blocked the request.`);
  }

  try {
    JSON.parse(text);
  } catch (error) {
    return fail(`Asset ${uid} is not valid JSON: ${message(error)}`);
  }

  const parsed = parseRenderProfiles(text, "profiles asset");
  if (!Object.keys(parsed.profiles).length && !parsed.errors.length) {
    return fail(`Asset ${uid} has no profiles. Add at least one profile key to the JSON.`);
  }
  return { profiles: parsed.profiles, issues: parsed.errors, failed: false };
}

export interface ConfigWithSharedProfiles {
  config: AppInstallationConfig;
  /** Problems loading the shared asset. Empty when there is no asset UID or it loaded. */
  issues: string[];
}

/**
 * Returns App Config with the shared asset's profiles merged over the inline `profiles`.
 * On failure the inline profiles are kept, and `issues` explains what did not load.
 */
export async function withSharedProfiles(
  config: AppInstallationConfig,
  stack: AssetStackLike | undefined
): Promise<ConfigWithSharedProfiles> {
  const uid = typeof config.profilesAssetUid === "string" ? config.profilesAssetUid.trim() : "";
  if (!uid) return { config, issues: [] };

  const shared = await loadSharedProfiles(stack, uid);
  if (shared.failed) return { config, issues: shared.issues };

  const inline = config.profiles && typeof config.profiles === "object" ? config.profiles : {};
  const merged = { ...inline, ...shared.profiles };
  return {
    config: { ...config, profiles: merged as AppInstallationConfig["profiles"] },
    issues: shared.issues,
  };
}
