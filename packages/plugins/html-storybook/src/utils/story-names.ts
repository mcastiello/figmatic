/**
 * Split a Figma label into the word segments used by generated identifiers.
 *
 * @param {string} value Original Figma label.
 * @returns {string[]} Word segments suitable for identifiers.
 */
export function storyNameWords(value: string): string[] {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .match(/[a-z\d]+/gi) ?? []
  );
}

/**
 * Capitalize the first character of one identifier segment.
 *
 * @param {string} value Identifier segment.
 * @returns {string} Segment with its first character capitalized.
 */
export function capitalizeWord(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Allocate a distinct export or control name within a story file.
 *
 * @param {string} base Preferred name.
 * @param {Set<string>} names Names already allocated.
 * @returns {string} Allocated name.
 */
export function uniqueName(base: string, names: Set<string>): string {
  let name = base;
  for (let suffix = 2; names.has(name); suffix++) name = `${base}${suffix}`;
  names.add(name);
  return name;
}
