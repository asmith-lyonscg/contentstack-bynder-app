import { createContext } from "react";
import type UiLocation from "@contentstack/app-sdk/dist/src/uiLocation";
import type { AppInstallationConfig } from "../../lib/types";

export interface MarketplaceAppContextValue {
  appSdk: UiLocation | null;
  /** App Config with any shared profiles asset already merged in. */
  appConfig: AppInstallationConfig | null;
  /** Problems loading the shared profiles asset. Empty when none is set or it loaded. */
  profilesAssetIssues: string[];
}

export const MarketplaceAppContext = createContext<MarketplaceAppContextValue>({
  appSdk: null,
  appConfig: null,
  profilesAssetIssues: [],
});
