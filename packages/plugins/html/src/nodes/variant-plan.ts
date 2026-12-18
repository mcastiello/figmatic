type Variant = {
  values: ReadonlyMap<string, readonly string[]>;
  pseudoClasses: readonly string[];
};

function matchesBaseline(variant: Variant, baseline: Variant): boolean {
  return Array.from(variant.values).every(([type, values]) => {
    const active = baseline.values.get(type);
    return active !== undefined && values.every((value) => active.includes(value));
  });
}

export function planVariants(variants: readonly Variant[]) {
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
  const storyBaselines = variants.map(() => -1);
  for (const { index } of interactive) {
    if (!baseline.some((candidate) => matchesBaseline(variants[index], variants[candidate]))) baseline.push(index);
  }
  const baselineSet = new Set(baseline);
  const options = variants.map(({ values }, index) =>
    baselineSet.has(index) ? Object.fromEntries(values) : undefined,
  );
  if (!interactive.length) return { options, storyBaselines: variants.map((_, index) => index) };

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
    const host = `.fv${index.toString(36)}`;
    const seen = new Set<string>();
    const exclusion = () => (seen.size ? `:not(:is(${Array.from(seen).join(",")}))` : "");
    for (const { index: state, selector } of interactive) {
      if (!matchesBaseline(variants[state], variants[index])) continue;
      if (storyBaselines[state] === -1) storyBaselines[state] = index;
      if (seen.has(selector)) continue;
      selectors[state].push(`${host}${selector}${exclusion()}`);
      seen.add(selector);
    }
    selectors[index].push(`${host}${exclusion()}`);
  }
  return { options, selectors, storyBaselines };
}
