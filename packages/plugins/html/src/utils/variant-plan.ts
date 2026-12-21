import { variantClass } from "./variant-selection";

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
  selectors?: string[][];
  storyBaselines: number[];
};

/**
 * Plans selectable variants, CSS pseudo states, and authored Storybook baselines.
 * @param {readonly Variant[]} variants Parsed variant combinations.
 * @param {VariantValues | undefined} declaredDefaults Defaults from Figma property definitions.
 * @returns {VariantPlan} Runtime options, defaults, and selectors in variant order.
 */
export function planVariants(variants: readonly Variant[], declaredDefaults?: VariantValues): VariantPlan {
  const baseline = variants.flatMap(({ pseudoClasses }, index) => (pseudoClasses.length ? [] : [index]));
  const interactive = variants.flatMap(({ values, pseudoClasses }, index) =>
    pseudoClasses.length
      ? [
          {
            index,
            selector: [...pseudoClasses]
              .sort()
              .map((name) => `:${name}`)
              .join(""),
            count: pseudoClasses.length,
            specificity: Array.from(values.values()).reduce((count, values) => count + values.length, 0),
            active: Number(pseudoClasses.includes("active")),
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
  if (!interactive.length) return { defaults, options, storyBaselines: variants.map((_, index) => index) };

  interactive.sort(
    (left, right) =>
      right.count - left.count ||
      right.specificity - left.specificity ||
      right.active - left.active ||
      left.index - right.index,
  );
  const selectors: string[][] = variants.map(() => []);
  for (const index of baseline) {
    storyBaselines[index] = index;
    const host = `.${variantClass(index)}`;
    const seen = new Set<string>();
    const exclusion = () => (seen.size ? `:not(:is(${Array.from(seen).join(", ")}))` : "");
    for (const { index: state, selector } of interactive) {
      if (!matchesState(state, index)) continue;
      if (storyBaselines[state] === -1) storyBaselines[state] = index;
      if (seen.has(selector)) continue;
      selectors[state].push(`${host}${selector}${exclusion()}`);
      seen.add(selector);
    }
    selectors[index].push(`${host}${exclusion()}`);
  }
  return { defaults, options, selectors, storyBaselines };
}
