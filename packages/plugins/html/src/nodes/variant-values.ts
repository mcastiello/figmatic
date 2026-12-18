const pseudoClasses = new Set([
  "active",
  "any-link",
  "autofill",
  "checked",
  "disabled",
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
]);

// Require a colon for common design labels such as Default and Empty.
const explicitPseudoClasses = new Set([
  "default",
  "empty",
  "link",
  "modal",
  "open",
  "root",
  "scope",
  "target",
  "visited",
]);

export function parseVariantValue(value: string): { values: string[]; pseudoClasses: string[] } {
  const values = new Set<string>();
  const states = new Set<string>();

  for (const part of value.split(",")) {
    const token = part.trim();
    if (!token) continue;

    const explicit = token.startsWith(":");
    const pseudo = token.replace(/^:\s*/, "").toLowerCase().replace(/\s+/g, "-");
    if (pseudoClasses.has(pseudo) || (explicit && explicitPseudoClasses.has(pseudo))) {
      states.add(pseudo);
    } else {
      values.add(token);
    }
  }

  return { values: [...values], pseudoClasses: [...states] };
}

export function parseVariantLabel(name: string): { values: Map<string, string[]>; pseudoClasses: string[] } {
  const values = new Map<string, string[]>();
  const states = new Set<string>();

  for (const assignment of name.split(/,(?=[^,=]+=)/)) {
    const separator = assignment.indexOf("=");
    if (separator <= 0) continue;

    const dimension = assignment.slice(0, separator).trim();
    if (!dimension) continue;

    const { values: choices, pseudoClasses: pseudos } = parseVariantValue(assignment.slice(separator + 1));
    if (choices.length) values.set(dimension, [...new Set([...(values.get(dimension) ?? []), ...choices])]);
    for (const pseudo of pseudos) states.add(pseudo);
  }

  return { values, pseudoClasses: [...states] };
}
