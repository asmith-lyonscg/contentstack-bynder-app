import type { AdditionalFieldDefinition, AdditionalFieldEnumOption, SavedBynderAsset } from "./types";

export function isAuthorValue(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
}

/** Display label for a stored enum/string/number/boolean additional value. */
export function additionalDisplayValue(
  field: AdditionalFieldDefinition,
  value: string | number | boolean | undefined
): string {
  if (value === undefined) return "";
  if (field.type === "boolean") return value === true ? "Yes" : "No";
  if (field.type === "enum") {
    const match = field.options?.find((option) => option.value === value);
    if (match) return match.label;
  }
  return String(value);
}

export function additionalHasValue(
  field: AdditionalFieldDefinition,
  value: string | number | boolean | undefined
): boolean {
  if (field.type === "boolean") return typeof value === "boolean";
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value);
  return false;
}

export function enumDefaultValue(field: AdditionalFieldDefinition): string | number | undefined {
  if (field.type !== "enum" || !field.options?.length) return undefined;
  return field.options.find((option) => option.isDefault)?.value;
}

/** True when enum options must stay unique and every asset needs a value. */
export function isUniqueRequiredEnum(field: AdditionalFieldDefinition): boolean {
  return field.type === "enum" && field.required === true && field.unique === true;
}

/**
 * Seed for a unique+required enum: prefer `isDefault` when free, otherwise the next
 * unused option in config order.
 */
export function nextUniqueEnumSeed(
  field: AdditionalFieldDefinition,
  used: ReadonlySet<string>
): string | number | undefined {
  if (field.type !== "enum" || !field.options?.length) return undefined;
  const free = (value: string | number) => !used.has(String(value));
  const preferred = enumDefaultValue(field);
  if (preferred !== undefined && free(preferred)) return preferred;
  for (const option of field.options) {
    if (free(option.value)) return option.value;
  }
  return undefined;
}

/** Values already taken by other assets for one additional property. */
export function takenAdditionalValues(
  field: AdditionalFieldDefinition,
  assets: readonly SavedBynderAsset[] | undefined,
  exceptAssetId?: string
): Set<string> {
  const taken = new Set<string>();
  for (const asset of assets ?? []) {
    if (exceptAssetId && asset.id === exceptAssetId) continue;
    const value = asset.additional?.[field.property];
    if (!additionalHasValue(field, value)) continue;
    taken.add(String(value));
  }
  return taken;
}

function withAdditionalValue(
  asset: SavedBynderAsset,
  property: string,
  value: string | number | boolean | undefined
): SavedBynderAsset {
  const current = { ...(asset.additional ?? {}) };
  if (value === undefined || value === "") delete current[property];
  else current[property] = value;
  const next = { ...asset };
  if (Object.keys(current).length) next.additional = current;
  else delete next.additional;
  return next;
}

/**
 * Set an additional value on one asset. When the field is `unique` and another
 * asset already holds that value, swap the two values.
 */
export function applyAdditionalValue(
  assets: readonly SavedBynderAsset[],
  assetId: string,
  field: AdditionalFieldDefinition,
  value: string | number | boolean | undefined
): SavedBynderAsset[] {
  const focused = assets.find((asset) => asset.id === assetId);
  if (!focused) return [...assets];
  const previous = focused.additional?.[field.property];
  const clearing = value === undefined || value === "";
  const shouldSwap =
    field.unique === true &&
    !clearing &&
    additionalHasValue(field, value) &&
    String(previous) !== String(value);

  if (!shouldSwap) {
    return assets.map((asset) => (asset.id === assetId ? withAdditionalValue(asset, field.property, value) : asset));
  }

  return assets.map((asset) => {
    if (asset.id === assetId) return withAdditionalValue(asset, field.property, value);
    if (String(asset.additional?.[field.property]) === String(value)) {
      return withAdditionalValue(asset, field.property, previous);
    }
    return asset;
  });
}

/** Required / unique problems for the current asset list. */
export function additionalFieldIssues(
  fields: readonly AdditionalFieldDefinition[],
  assets: readonly SavedBynderAsset[] | undefined
): string[] {
  if (!fields.length) return [];
  const list = assets ?? [];
  const issues: string[] = [];

  for (const field of fields) {
    if (field.required) {
      const missing = list.filter((asset) => !additionalHasValue(field, asset.additional?.[field.property]));
      if (missing.length) {
        issues.push(
          list.length === 1
            ? `“${field.label}” is required.`
            : `“${field.label}” is required on every asset (${missing.length} missing).`
        );
      }
    }
    if (field.unique && list.length > 1) {
      const seen = new Map<string, number>();
      for (const asset of list) {
        const value = asset.additional?.[field.property];
        if (!additionalHasValue(field, value)) continue;
        const key = String(value);
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      const dupes = [...seen.entries()].filter(([, count]) => count > 1);
      if (dupes.length) {
        issues.push(`“${field.label}” must be unique across assets.`);
      }
    }
  }

  return issues;
}

export function summaryAdditionalFields(
  fields: readonly AdditionalFieldDefinition[]
): AdditionalFieldDefinition[] {
  return fields.filter((field) => field.showInSummary);
}

export function formatSummaryCells(
  fields: readonly AdditionalFieldDefinition[],
  assets: readonly SavedBynderAsset[] | undefined
): Record<string, Record<string, string>> {
  const columns = summaryAdditionalFields(fields);
  const out: Record<string, Record<string, string>> = {};
  if (!columns.length || !assets?.length) return out;
  for (const asset of assets) {
    const row: Record<string, string> = {};
    for (const field of columns) {
      row[field.property] = additionalDisplayValue(field, asset.additional?.[field.property]);
    }
    out[asset.id] = row;
  }
  return out;
}

export type { AdditionalFieldEnumOption };
