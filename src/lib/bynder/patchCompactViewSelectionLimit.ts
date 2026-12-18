/**
 * Universal Compact View has no selection-cap prop. Subscribe to its zustand
 * selection store and clamp MultiSelect picks to `maxLimit` (newest extras drop).
 */
export function installCompactViewSelectionLimit(maxLimit: number | undefined): () => void {
  const limit = typeof maxLimit === "number" && Number.isFinite(maxLimit) ? Math.floor(maxLimit) : 0;
  if (limit < 1) return () => undefined;

  let active = true;
  let unsubscribe: (() => void) | undefined;

  void import("@bynder/compact-view/useSelectionStore.js")
    .then(({ useSelectionStore: store }) => {
      if (!active || !store?.subscribe || !store.getState) return;

      const clamp = (selection: { type: string; value: { id: string } }[]) => {
        if (selection.length <= limit) return;
        store.getState().setSelection(selection.slice(0, limit));
      };

      clamp(store.getState().selection);
      unsubscribe = store.subscribe((state) => clamp(state.selection));
    })
    .catch(() => {
      // Compact View internals moved; onSuccess still slices to maxLimit.
    });

  return () => {
    active = false;
    unsubscribe?.();
  };
}
