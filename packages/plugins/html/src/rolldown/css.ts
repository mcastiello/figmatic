type NameMap = ReadonlyMap<string, string>;

const cssEscape = /\\(?:([\da-f]{1,6})(?:\r\n|[ \t\r\n\f])?|([^\r\n\f]))/gi;
const identifierCharacter = "[-\\w\\u0080-\\uFFFF]";
const identifier =
  "(?:" + identifierCharacter + "|" + /\\(?:[\da-f]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f])/.source + ")+";
const customProperties = new RegExp("(?<![-\\w])(--" + identifier + ")([ \\t\\r\\n\\f]*:)?", "gi");
const quoted = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/;
const url = "url\\((?:" + /\\[\s\S]/.source + "|" + quoted.source + "|" + /[^)"'\\]/.source + ")*\\)";
const cssParts = new RegExp(
  [
    /\/\*[\s\S]*?(?:\*\/|$)/.source,
    url,
    quoted.source,
    /\$\{[^{}]*\}/.source,
    /[ \t\r\n\f]+/.source,
    "@?" + identifier,
    /[\s\S]/.source,
  ].join("|"),
  "gi",
);
const whitespace = /^[ \t\r\n\f]+$/;
const trimBefore = new Set(["{", "}", ")", ";", ","]);
const trimAfter = new Set(["{", "}", "(", ":", ";", ","]);
const declarations = new Set(["{", "}", ";"]);
const openBlocks = new Set(["(", "[", "{"]);
const closeBlocks = new Set([")", "]", "}"]);

/**
 * Finds a stable short CSS property name for each token and generated custom property.
 *
 * @param {Iterable<string>} sources Generated styles and source strings participating in the same build.
 * @returns {NameMap} Original names and their shorter aliases.
 */
export function createCssPropertyMap(sources: Iterable<string>): NameMap {
  const reserved = new Set<string>();
  const properties = new Set<string>();
  for (const source of sources) {
    for (const [, identifier, declaration] of source.matchAll(customProperties)) {
      const name = decodeIdentifier(identifier);
      reserved.add(name);
      // A prefix in a dynamically composed name is not a custom property.
      if (
        name !== "--figmatic-instance-" &&
        (declaration || name.startsWith("--figma-") || name.startsWith("--figmatic-"))
      ) {
        properties.add(name);
      }
    }
  }

  const aliases = new Map<string, string>();
  let index = 0;
  for (const name of [...properties].sort()) {
    let alias = "--f" + index.toString(36);
    while (reserved.has(alias)) alias = "--f" + (++index).toString(36);
    if (alias.length >= name.length) continue;
    aliases.set(name, alias);
    index++;
  }
  return aliases;
}

/**
 * Compacts generated CSS while preserving quoted text, URLs, and meaningful CSS spaces.
 *
 * @param {string} css Generated stylesheet or CSS declaration list.
 * @param {NameMap} [aliases] Custom property names to replace.
 * @param {NameMap} [attributes] HTML attribute names to replace in CSS selectors.
 * @returns {string} Compact CSS with rewritten references.
 */
export function compactCss(css: string, aliases?: NameMap, attributes?: NameMap): string {
  const parts = css.match(cssParts) ?? [];
  rewrite(parts, aliases, attributes, true);
  return minifySpaces(parts);
}

/**
 * Rewrites variable references in an isolated CSS value without changing its original formatting.
 *
 * @param {string} value CSS supplied in a paint attribute, style value, or generated JavaScript value.
 * @param {NameMap} aliases Custom property names to replace.
 * @returns {string} The CSS value with rewritten variable references.
 */
export function rewriteCssValue(value: string, aliases: NameMap): string {
  if (!aliases.size) return value;
  const name = aliases.get(value);
  if (name) return name;
  const parts = value.match(cssParts) ?? [];
  rewrite(parts, aliases);
  return parts.join("");
}

/**
 * Decodes CSS escapes to reserve and match an identifier's actual name.
 *
 * @param {string} name CSS custom property name or attribute selector.
 * @returns {string} The decoded CSS identifier.
 */
function decodeIdentifier(name: string): string {
  return name.replace(cssEscape, (_, hex: string | undefined, escaped: string | undefined) => {
    if (escaped !== undefined) return escaped;
    const code = Number.parseInt(hex ?? "", 16);
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? "\ufffd" : String.fromCodePoint(code);
  });
}

/**
 * Finds the next CSS token that carries syntax following a possible property name.
 *
 * @param {readonly string[]} parts CSS tokens, quotes, and punctuation.
 * @param {number} index Position of the current CSS token.
 * @returns {string | undefined} The next relevant token, if present.
 */
function nextPart(parts: readonly string[], index: number): string | undefined {
  for (let cursor = index + 1; cursor < parts.length; cursor++) {
    const part = parts[cursor];
    if (!whitespace.test(part) && !part.startsWith("/*")) return part;
  }
}

/**
 * Replaces complete identifiers in CSS declaration, function, and selector positions.
 *
 * @param {string[]} parts CSS token fragments to rewrite in place.
 * @param {NameMap | undefined} aliases Custom property names to replace.
 * @param {NameMap | undefined} [attributes] HTML attribute names to replace in CSS selectors.
 * @param {boolean} [stylesheet] Whether declarations and attribute selectors are available.
 * @returns {void}
 */
function rewrite(parts: string[], aliases?: NameMap, attributes?: NameMap, stylesheet = false): void {
  if (!aliases?.size && !attributes?.size) return;
  let previous = "";
  let beforePrevious = "";
  for (const [index, part] of parts.entries()) {
    if (whitespace.test(part) || part.startsWith("/*")) continue;

    const reference =
      previous === "(" &&
      (beforePrevious.toLowerCase() === "var" || (stylesheet && beforePrevious.toLowerCase() === "style"));
    const name = part.startsWith("--") || previous === "[" || reference ? decodeIdentifier(part) : part;
    const alias = aliases?.get(name);
    if (
      alias &&
      (reference || (stylesheet && (previous.toLowerCase() === "@property" || nextPart(parts, index) === ":")))
    ) {
      parts[index] = alias;
    } else if (stylesheet && previous === "[") {
      parts[index] = attributes?.get(name) ?? part;
    }
    beforePrevious = previous;
    previous = part;
  }
}

/**
 * Removes layout whitespace without joining descendant selectors, names, or math operators.
 *
 * @param {readonly string[]} parts CSS tokens with preserved quoted strings and URLs.
 * @returns {string} CSS with only the required separator whitespace.
 */
function minifySpaces(parts: readonly string[]): string {
  const output: string[] = [];
  let previous = "";
  let pending = false;
  for (const part of parts) {
    if (whitespace.test(part)) {
      pending = true;
      continue;
    }

    // Retain a whitespace-only custom property value.
    const emptyValue = previous === ":" && (part === ";" || part === "}");
    if (pending && previous && (emptyValue || (!trimBefore.has(part) && !trimAfter.has(previous)))) {
      output.push(" ");
    }
    output.push(part);
    previous = part;
    pending = false;
  }
  return output.join("");
}

/**
 * Locates property names in compiled component source, including inline styles and paint bindings.
 * @param {string} source Optimized TypeScript containing generated CSS and HTML.
 * @returns {Set<string>} Exact CSS property identifiers present in the module.
 */
export function collectCssProperties(source: string): Set<string> {
  return new Set(Array.from(source.matchAll(customProperties), ([, name]) => decodeIdentifier(name)));
}

/**
 * Collects every token dependency across default, mode, and theme declarations.
 *
 * @param {string} css The generated token stylesheet.
 * @returns {ReadonlyMap<string, ReadonlySet<string>>} Possible var() references by declared token.
 */
export function collectTokenDependencies(css: string): ReadonlyMap<string, ReadonlySet<string>> {
  const parts = syntaxParts(css);
  const graph = new Map<string, Set<string>>();
  for (let index = 0; index < parts.length; index++) {
    const name = customPropertyName(parts[index]);
    if (!name || !startsDeclaration(parts, index)) continue;
    const references = graph.get(name) ?? new Set<string>();
    graph.set(name, references);
    index = readTokenValue(parts, index + 2, references);
  }
  return graph;
}

/**
 * Expands the set of locally used tokens with their possible dependencies.
 *
 * @param {Iterable<string>} names CSS property names used directly by the component.
 * @param {ReadonlyMap<string, ReadonlySet<string>>} dependencies Dependencies from the shared stylesheet.
 * @returns {Set<string>} Used names including transitive and fallback references.
 */
export function expandTokenDependencies(
  names: Iterable<string>,
  dependencies: ReadonlyMap<string, ReadonlySet<string>>,
): Set<string> {
  const used = new Set(names);
  for (const name of used) {
    for (const dependency of dependencies.get(name) ?? []) used.add(dependency);
  }
  return used;
}

/**
 * Splits CSS into meaningful lexemes without opening quoted text, URLs, or comments.
 *
 * @param {string} css Stylesheet or standalone CSS value.
 * @returns {string[]} CSS tokens without separator whitespace and comments.
 */
function syntaxParts(css: string): string[] {
  return (css.match(cssParts) ?? []).filter((part) => !whitespace.test(part) && !part.startsWith("/*"));
}

/**
 * Reads an exact custom property name from one lexeme.
 *
 * @param {string} part CSS syntax token.
 * @returns {string | undefined} Decoded custom property name.
 */
function customPropertyName(part: string): string | undefined {
  if (!part.startsWith("--") && !part.startsWith("\\")) return;
  const name = decodeIdentifier(part);
  if (name.length > 2 && name.startsWith("--")) return name;
}

/**
 * Determines whether the current name begins a CSS declaration.
 *
 * @param {readonly string[]} parts CSS tokens without separator whitespace or comments.
 * @param {number} index Position of the potential property name.
 * @returns {boolean} Whether the token begins a declaration.
 */
function startsDeclaration(parts: readonly string[], index: number): boolean {
  return parts[index + 1] === ":" && (index === 0 || declarations.has(parts[index - 1]));
}

/**
 * Reads var() references up to the end of one declaration's value.
 *
 * @param {readonly string[]} parts CSS tokens without separator whitespace or comments.
 * @param {number} start First token in the declared value.
 * @param {Set<string>} references Receives all variable references, including fallbacks.
 * @returns {number} Offset of the next declaration or block delimiter.
 */
function readTokenValue(parts: readonly string[], start: number, references: Set<string>): number {
  let depth = 0;
  let index = start;
  for (; index < parts.length; index++) {
    const part = parts[index];
    if (depth === 0 && (part === ";" || part === "}")) break;
    if (openBlocks.has(part)) depth++;
    else if (closeBlocks.has(part)) depth--;
    if (parts[index - 1] !== "(" || parts[index - 2]?.toLowerCase() !== "var") continue;
    const reference = customPropertyName(part);
    if (reference) references.add(reference);
  }
  return index;
}
