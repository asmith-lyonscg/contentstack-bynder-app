/// <reference types="vite/client" />

declare module "@bynder/compact-view/useSelectionStore.js" {
  type SelectionEntry = { type: string; value: { id: string } };
  type SelectionStore = {
    selection: SelectionEntry[];
    setSelection: (next: SelectionEntry[]) => void;
    selectAssets: (assets: unknown[]) => void;
  };
  export const useSelectionStore: (() => SelectionStore) & {
    getState: () => SelectionStore;
    subscribe: (listener: (state: SelectionStore) => void) => () => void;
  };
}
