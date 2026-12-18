import { useEffect, useState, type ReactNode } from "react";
import ContentstackAppSDK from "@contentstack/app-sdk";
import type UiLocation from "@contentstack/app-sdk/dist/src/uiLocation";
import { MarketplaceAppContext } from "../contexts/marketplaceContext";
import type { AppInstallationConfig } from "../../lib/types";
import { withSharedProfiles } from "../../lib/sharedProfiles";

interface ProviderProps {
  children?: ReactNode;
  /** Rendered when the SDK cannot start. The default is the standard error panel. */
  whenUnavailable?: ReactNode;
}

export function MarketplaceAppProvider({ children, whenUnavailable }: ProviderProps) {
  const [failed, setFailed] = useState(false);
  const [appSdk, setAppSdk] = useState<UiLocation | null>(null);
  const [appConfig, setAppConfig] = useState<AppInstallationConfig | null>(null);
  const [profilesAssetIssues, setProfilesAssetIssues] = useState<string[]>([]);

  useEffect(() => {
    ContentstackAppSDK.init()
      .then(async (sdk) => {
        setAppSdk(sdk);
        sdk.location.CustomField?.frame?.enableAutoResizing();
        let config: AppInstallationConfig = {};
        try {
          config = ((await sdk.getConfig()) as AppInstallationConfig) ?? {};
        } catch {
          config = {};
        }
        const shared = await withSharedProfiles(config, sdk.stack);
        setProfilesAssetIssues(shared.issues);
        setAppConfig(shared.config);
      })
      .catch(() => {
        setFailed(true);
      });
  }, []);

  if (failed) {
    if (whenUnavailable) return whenUnavailable;
    return (
      <div className="app-failed">
        <h3>Could not initialize the Contentstack App SDK</h3>
        <p>
          Open this app from a Custom Field, App Configuration, or Content Type Sidebar location in
          Contentstack, or check that Developer Hub hosting points at this origin.
        </p>
      </div>
    );
  }

  // Field hydrate is one-shot, so it must see App Config on its first run.
  if (!appSdk || appConfig === null) {
    return <div className="app-loading">Loading Bynder Image Settings…</div>;
  }

  return (
    <MarketplaceAppContext.Provider value={{ appSdk, appConfig, profilesAssetIssues }}>
      {children}
    </MarketplaceAppContext.Provider>
  );
}
