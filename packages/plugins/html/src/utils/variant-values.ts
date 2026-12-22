const pseudoClasses = new Set([
  "active",
  "any-link",
  "autofill",
  "blur",
  "checked",
  "disabled",
  "empty",
  "enabled",
  "first-child",
  "first-of-type",
  "focus",
  "focus-visible",
  "focus-within",
  "fullscreen",
  "hover",
  "in-range",
  "indeterminate",
  "invalid",
  "last-child",
  "last-of-type",
  "link",
  "only-child",
  "only-of-type",
  "optional",
  "out-of-range",
  "picture-in-picture",
  "placeholder-shown",
  "popover-open",
  "read-only",
  "read-write",
  "required",
  "user-invalid",
  "user-valid",
  "valid",
  "visited",
]);

// These design labels still need a colon to select their CSS meaning.
const explicitPseudoClasses = new Set(["default", "modal", "open", "root", "scope", "target"]);

/**
 * Splits authored property values into selections and CSS pseudo classes.
 * @param {string} value Authored variant property value.
 * @param {string} separator Configured separator within a property value.
 * @returns {{ values: string[], pseudoClasses: string[] }} Ordered selections and active pseudo classes.
 */
export function parseVariantValue(value: string, separator = ";"): { values: string[]; pseudoClasses: string[] } {
  const values = new Set<string>();
  const states = new Set<string>();
  const parts = separator ? value.split(separator) : [value];

  for (const part of parts) {
    const token = part.trim();
    if (!token) continue;

    const explicit = token.startsWith(":");
    const normalized = token.replace(/^:\s*/, "").toLowerCase().replace(/\s+/g, "-");
    const pseudo = normalized === "readonly" ? "read-only" : normalized;
    if (pseudoClasses.has(pseudo) || (explicit && explicitPseudoClasses.has(pseudo))) {
      states.add(pseudo);
    } else {
      values.add(token);
    }
  }

  return { values: [...values], pseudoClasses: [...states] };
}

/**
 * Reads the property assignments on an authored variant name.
 * @param {string} name Figma variant name.
 * @param {string} separator Configured separator within a property value.
 * @returns {{ values: Map<string, string[]>, pseudoClasses: string[], pseudoOnlyDimensions: string[] }} Selections and CSS states.
 */
export function parseVariantLabel(
  name: string,
  separator = ";",
): { values: Map<string, string[]>; pseudoClasses: string[]; pseudoOnlyDimensions: string[] } {
  const values = new Map<string, string[]>();
  const states = new Set<string>();
  const dimensionsWithStates = new Set<string>();

  for (const assignment of name.split(/,(?=[^,=]+=)/)) {
    const equals = assignment.indexOf("=");
    if (equals <= 0) continue;

    const dimension = assignment.slice(0, equals).trim();
    if (!dimension) continue;

    const { values: choices, pseudoClasses: pseudos } = parseVariantValue(assignment.slice(equals + 1), separator);
    if (choices.length) values.set(dimension, [...new Set([...(values.get(dimension) ?? []), ...choices])]);
    if (pseudos.length) dimensionsWithStates.add(dimension);
    for (const pseudo of pseudos) states.add(pseudo);
  }

  const pseudoOnlyDimensions = [...dimensionsWithStates].filter((dimension) => !values.has(dimension));
  return { values, pseudoClasses: [...states], pseudoOnlyDimensions };
}
