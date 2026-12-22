import { variantClassAliases } from "./variant-selection";
import type { VariantStateSelector } from "../types/template";

const componentStates: Readonly<Record<string, string>> = {
  blur: ":not(:focus)",
  checked: ':is(:checked, [checked], [aria-checked="true"])',
  disabled: ':is(:disabled, [disabled], [aria-disabled="true"])',
  invalid: ':is(:invalid, [aria-invalid="true"])',
  "read-only": ':is([readonly], [aria-readonly="true"])',
  required: ":is(:required, [required])",
  valid: ':is(:valid, [aria-invalid="false"]):not([aria-invalid="true"])',
};

const textboxStates: Readonly<Record<string, string>> = {
  blur: ":not(:focus-within)",
  disabled: "[data-figma-input-disabled]",
  empty: "[data-figma-input-empty]",
  enabled: ":not([data-figma-input-disabled])",
  focus: ":focus-within",
  "focus-visible": ":is(:focus-visible, :has([data-figma-input]:focus-visible))",
  invalid: ':is([data-figma-input-validity="invalid"], [aria-invalid="true"])',
  optional: ":not([required])",
  "placeholder-shown": "[data-figma-input-placeholder-shown]",
  "read-only": "[readonly]",
  "read-write": ":not([readonly], [data-figma-input-disabled])",
  required: "[required]",
  valid: '[data-figma-input-validity="valid"]:not([aria-invalid="true"])',
};

/**
 * Resolves a browser state for the custom-element host.
 *
 * @param {string} name Canonical Figma pseudo-class name.
 * @param {boolean} textbox Whether the host delegates editing to a text layer.
 * @returns {string} CSS selector appended to the host.
 */
function stateSelector(name: string, textbox: boolean): string {
  return (textbox ? textboxStates[name] : undefined) ?? componentStates[name] ?? `:${name}`;
}

type VariantValues = ReadonlyMap<string, readonly string[]>;

type Variant = {
  values: VariantValues;
  pseudoClasses: readonly string[];
  pseudoOnlyDimensions?: readonly string[];
};

/**
 * Checks whether the baseline selections satisfy an interactive variant.
 * @param {VariantValues} required Authored or defaulted selections for the interactive variant.
 * @param {VariantValues} baseline Selections for the baseline variant.
 * @param {boolean} exact Whether each property must have the same number of selections.
 * @returns {boolean} Whether the variant can use this baseline.
 */
function matchesBaseline(required: VariantValues, baseline: VariantValues, exact: boolean): boolean {
  return Array.from(required).every(([type, values]) => {
    const active = baseline.get(type);
    return (
      active !== undefined &&
      (!exact || active.length === values.length) &&
      values.every((value) => active.includes(value))
    );
  });
}

type VariantPlan = {
  defaults: Map<string, readonly string[]>;
  options: (Record<string, readonly string[]> | undefined)[];
  selectors: string[][];
  stateSelectors: VariantStateSelector[];
  interactive: boolean;
  storyBaselines: number[];
};

/**
 * Plans selectable variants, CSS pseudo states, and authored Storybook baselines.
 * @param {readonly Variant[]} variants Parsed variant combinations.
 * @param {VariantValues | undefined} declaredDefaults Defaults from Figma property definitions.
 * @param {boolean} textbox Whether selectors target an editable textbox host.
 * @returns {VariantPlan} Runtime options, defaults, and selectors in variant order.
 */
export function planVariants(
  variants: readonly Variant[],
  declaredDefaults?: VariantValues,
  textbox = false,
): VariantPlan {
  const baseline = variants.flatMap(({ pseudoClasses }, index) => (pseudoClasses.length ? [] : [index]));
  const interactive = variants.flatMap(({ values, pseudoClasses }, index) =>
    pseudoClasses.length
      ? [
          {
            index,
            selector: [...pseudoClasses]
              .sort()
              .map((name) => stateSelector(name, textbox))
              .join(""),
            count: pseudoClasses.length,
            specificity: Array.from(values.values()).reduce((count, values) => count + values.length, 0),
            active: Number(pseudoClasses.includes("active")),
            blur: Number(pseudoClasses.includes("blur")),
          },
        ]
      : [],
  );

  const defaults = new Map(Array.from(declaredDefaults ?? []).filter(([, values]) => values.length));
  for (const index of [...baseline, ...interactive.map(({ index }) => index)]) {
    for (const [type, values] of variants[index].values) {
      if (values.length && !defaults.has(type)) defaults.set(type, values);
    }
  }

  const selections = variants.map(({ values }) => new Map([...defaults, ...values]));
  const matchesState = (state: number, candidate: number): boolean => {
    const variant = variants[state];
    const usesDefaults = Boolean(variant.pseudoOnlyDimensions?.length);
    return matchesBaseline(usesDefaults ? selections[state] : variant.values, selections[candidate], usesDefaults);
  };

  const storyBaselines = variants.map(() => -1);
  for (const { index } of interactive) {
    if (!baseline.some((candidate) => matchesState(index, candidate))) baseline.push(index);
  }
  const baselineSet = new Set(baseline);
  const options = selections.map((values, index) => (baselineSet.has(index) ? Object.fromEntries(values) : undefined));
  const aliases = variantClassAliases(options);

  interactive.sort(
    (left, right) =>
      right.count - left.count ||
      right.specificity - left.specificity ||
      right.active - left.active ||
      left.blur - right.blur ||
      left.index - right.index,
  );
  const selectors: string[][] = variants.map(() => []);
  const stateSelectors: VariantStateSelector[] = [];
  for (const index of baseline) {
    storyBaselines[index] = index;
    const host = (aliases[index] ?? []).map((name) => "." + name).join("");
    const seen = new Set<string>();
    const exclusion = () => (seen.size ? `:not(:is(${Array.from(seen).join(", ")}))` : "");
    for (const { index: state, selector } of interactive) {
      if (!matchesState(state, index)) continue;
      if (storyBaselines[state] === -1) storyBaselines[state] = index;
      if (seen.has(selector)) continue;
      const condition = `${host}${selector}${exclusion()}`;
      selectors[state].push(condition);
      if (state !== index) stateSelectors.push({ baseline: index, index: state, selector: condition });
      seen.add(selector);
    }
    selectors[index].push(`${host}${exclusion()}`);
  }
  return { defaults, options, selectors, stateSelectors, storyBaselines, interactive: interactive.length > 0 };
}
