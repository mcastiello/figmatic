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
 * Format the component part of a Storybook title while preserving its slash groups.
 *
 * @param {string} title Authored component or component set name.
 * @returns {string} Readable component path for the Storybook sidebar.
 */
export function formatStoryTitle(title: string): string {
  return title
    .split("/")
    .map((segment) =>
      segment
        .trim()
        .replace(/(?<=[\p{L}\p{M}\p{N}])[-_]+(?=[\p{L}\p{N}])/gu, " ")
        .replace(/\(v\d+\)$|[\p{L}\p{M}\p{N}]+(?:['\u2019][\p{L}\p{M}\p{N}]+)*/gu, formatTitleWord),
    )
    .join("/");
}

/**
 * Split camel and Pascal casing while keeping initials and familiar acronym plurals.
 *
 * @param {string} word One authored word or generated version suffix.
 * @returns {string} Title-cased word or sequence of words.
 */
function formatTitleWord(word: string): string {
  if (word.startsWith("(")) return word;
  return word
    .replace(/(\p{Ll})(?=\p{Lu})/gu, "$1 ")
    .split(" ")
    .map((part) =>
      capitalizeWord(/^\p{Lu}{2,}s$/u.test(part) ? part : part.replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$1 ")),
    )
    .join(" ");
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
