import { kebabCase, uniqueAttributeNames } from "./export-names";

export type VariantOption = Readonly<Record<string, string | readonly string[] | undefined>>;

type VariantClassRows = readonly (readonly string[] | undefined)[];
type VariantClasses = { classes: VariantClassRows; aliases: VariantClassRows };

const variantClassCache = new WeakMap<readonly (VariantOption | undefined)[], VariantClasses>();

/**
 * Selects the available variant with the closest ordered match.
 * @param {readonly (VariantOption | undefined)[]} options Authored selections by variant index.
 * @param {ReadonlyMap<string, readonly string[]>} selected Current selections by variant type.
 * @returns {number} Index of the selected variant.
 */
export function matchVariantIndex(
  options: readonly (VariantOption | undefined)[],
  selected: ReadonlyMap<string, readonly string[]>,
): number {
  let preferred: number | undefined;
  let bestSpecificity = -1;
  let bestPreference = Infinity;

  candidate: for (const [index, option] of options.entries()) {
    if (option === undefined) continue;
    preferred ??= index;
    let specificity = 0;
    let preference = 0;

    for (const [type, values] of selected) {
      if (values.length === 0) continue;

      const value = option[type];
      if (value === undefined) continue candidate;
      const required = typeof value === "string" ? [value] : Array.from(new Set(value));
      if (required.length === 0) continue candidate;

      for (const item of required) {
        const position = values.indexOf(item);
        if (position === -1) continue candidate;
        preference += position;
      }
      specificity += required.length;
    }

    if (specificity > bestSpecificity || (specificity === bestSpecificity && preference < bestPreference)) {
      preferred = index;
      bestSpecificity = specificity;
      bestPreference = preference;
    }
  }
  return preferred ?? 0;
}

/**
 * Converts a generated variant index to its internal CSS class.
 * @param {number} index The selected generated variant index.
 * @returns {string} The CSS class assigned to the host.
 */
export const variantClass = (index: number): string => `fv${index.toString(36)}`;

/**
 * Lists the readable classes exposed on the component host.
 * @param {readonly (VariantOption | undefined)[]} options Authored selections by variant index.
 * @returns {VariantClassRows} Readable host classes in variant order.
 */
export function variantClassLists(options: readonly (VariantOption | undefined)[]): VariantClassRows {
  return classesForOptions(options).classes;
}

/**
 * Lists the compact classes used in generated CSS selectors.
 * @param {readonly (VariantOption | undefined)[]} options Authored selections by variant index.
 * @returns {VariantClassRows} Selector aliases and any overlap guards in variant order.
 */
export function variantClassAliases(options: readonly (VariantOption | undefined)[]): VariantClassRows {
  return classesForOptions(options).aliases;
}

/**
 * Builds and caches both class lists from the same authored options.
 * @param {readonly (VariantOption | undefined)[]} options Authored selections by variant index.
 * @returns {VariantClasses} Readable hooks and compact CSS aliases.
 */
function classesForOptions(options: readonly (VariantOption | undefined)[]): VariantClasses {
  const cached = variantClassCache.get(options);
  if (cached) return cached;

  const bases = new Map<string, string>();
  const rowKeys = options.map((option) => option && variantClassKeys(option, bases));
  const names = uniqueAttributeNames([...bases]);
  const aliases = new Map(Array.from(bases.keys(), (key, index) => [key, "v" + index]));
  const variantClasses = {
    classes: rowKeys.map((keys) => keys && rowClasses(keys, names, "variant-default")),
    aliases: disambiguate(rowKeys.map((keys) => keys && rowClasses(keys, aliases, "v" + aliases.size))),
  };
  variantClassCache.set(options, variantClasses);
  return variantClasses;
}

/**
 * Resolves the classes for a baseline with or without variant dimensions.
 * @param {readonly string[]} keys Exact type and value pairs selected by the baseline.
 * @param {ReadonlyMap<string, string>} names Class names by exact type and value.
 * @param {string} fallback Class shared by baselines without ordinary values.
 * @returns {readonly string[]} Classes for the baseline.
 */
function rowClasses(keys: readonly string[], names: ReadonlyMap<string, string>, fallback: string): readonly string[] {
  return keys.length ? keys.map((key) => names.get(key)!) : [fallback];
}

/**
 * Adds a row class where the value aliases also match another authored combination.
 * @param {VariantClassRows} rows Compact aliases by variant.
 * @returns {VariantClassRows} Exact selector classes by variant.
 */
function disambiguate(rows: VariantClassRows): VariantClassRows {
  const combinations = rows.map((row) => row && new Set(row));
  return rows.map((row, index) => {
    if (!row) return;
    const overlaps = combinations.some(
      (other, otherIndex) => other !== undefined && otherIndex !== index && row.every((name) => other.has(name)),
    );
    return overlaps ? [...row, variantClass(index)] : row;
  });
}

/**
 * Reserves the preferred class name for the values in one authored baseline.
 * @param {VariantOption} option Selected values by Figma variant type.
 * @param {Map<string, string>} bases Preferred names by exact type and value.
 * @returns {string[]} Authored value keys in selector order.
 */
function variantClassKeys(option: VariantOption, bases: Map<string, string>): string[] {
  const keys = new Set<string>();
  for (const [type, values] of Object.entries(option)) {
    const typeName = kebabCase(type) || "type";
    const selection = typeof values === "string" ? [values] : (values ?? []);
    for (const value of selection) {
      const key = JSON.stringify([type, value]);
      if (!bases.has(key)) bases.set(key, "variant-" + typeName + "-" + (kebabCase(value) || "value"));
      keys.add(key);
    }
  }
  return [...keys];
}
