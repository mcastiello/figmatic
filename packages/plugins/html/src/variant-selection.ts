type VariantOption = Readonly<Record<string, string | readonly string[] | undefined>>;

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
