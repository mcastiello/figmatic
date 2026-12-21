const defaultTagPrefix = "figmatic";
const windowsDeviceName = /^(?:aux|com[1-9]|con|lpt[1-9]|nul|prn)$/;

/**
 * Splits a Figma name into lowercase words separated by hyphens.
 * @param {string} name Authored Figma name.
 * @returns {string} Kebab-case name.
 */
export function kebabCase(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/([a-z\d])([A-Z])/g, "$1-$2")
      .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
      .toLowerCase()
      .match(/[a-z\d]+/g)
      ?.join("-") ?? ""
  );
}

/**
 * Makes a Figma name suitable for a cross-platform output path.
 * @param {string} name Authored Figma name.
 * @returns {string} Output path segment.
 */
export function exportPathSegment(name: string): string {
  const segment = kebabCase(name);
  return windowsDeviceName.test(segment) ? `${segment}-item` : segment;
}

/**
 * Normalizes the configured custom element prefix.
 * @param {string | undefined} prefix Preferred tag prefix.
 * @returns {string} Normalized or default prefix.
 */
export function normalizeTagPrefix(prefix?: string): string {
  const normalized = kebabCase(prefix ?? "");
  if (!normalized) return defaultTagPrefix;
  return /^\d/.test(normalized) ? `${defaultTagPrefix}-${normalized}` : normalized;
}

/**
 * Creates a valid TypeScript identifier from a Figma name.
 * @param {string} name Authored Figma name.
 * @returns {string} TypeScript identifier.
 */
export function identifier(name: string): string {
  const words =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z\d]+/gi) ?? [];
  const result = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  return /^\d/.test(result) ? `_${result}` : result || "Unnamed";
}

/**
 * Reserves a unique identifier within the given source file.
 * @param {string} base Preferred identifier.
 * @param {Set<string>} used Already reserved identifiers, updated with the result.
 * @returns {string} Reserved identifier.
 */
export function uniqueIdentifier(base: string, used: Set<string>): string {
  let name = base;
  for (let suffix = 2; used.has(name); suffix++) name = `${base}${suffix}`;
  used.add(name);
  return name;
}

/**
 * Assigns unique identifiers to a set of authored labels.
 * @param {Iterable<string>} labels Authored labels in output order.
 * @returns {Map<string, string>} Identifier for each label.
 */
export function uniqueNames(labels: Iterable<string>): Map<string, string> {
  const used = new Set<string>();
  return new Map(Array.from(labels, (label) => [label, uniqueIdentifier(identifier(label), used)]));
}

/**
 * Reserves unique attribute names while leaving authored numbered names available.
 * @param {readonly (readonly [string, string])[]} bases Record keys and preferred attribute names.
 * @returns {Map<string, string>} Unique attribute name for each key.
 */
export function uniqueAttributeNames(bases: readonly (readonly [string, string])[]): Map<string, string> {
  const reserved = new Set(bases.map(([, base]) => base));
  const used = new Set<string>();
  return new Map(
    bases.map(([key, base]) => {
      let attribute = base;
      if (used.has(attribute)) {
        for (let suffix = 2; reserved.has(attribute); suffix++) attribute = `${base}-${suffix}`;
        reserved.add(attribute);
      }
      used.add(attribute);
      return [key, attribute];
    }),
  );
}

/**
 * Converts a Figma node ID into a suffix safe for an HTML tag or module path.
 * @param {string} id Figma node ID.
 * @returns {string} Encoded ID suffix.
 */
export function nodeSuffix(id: string): string {
  return Array.from(id, (character) => character.codePointAt(0)?.toString(16)).join("-");
}
