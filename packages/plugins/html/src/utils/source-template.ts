const literalEscapes: Record<string, string> = {
  "\\": "\\\\",
  "`": "\\`",
  "${": "\\${",
  "\r": "\\r",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

const rawTextTags = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
]);
const classIdentifier = /^[a-z_$][\w$]*$/i;

type AttributeAliases = ReadonlyMap<string, readonly string[]>;
type Interpolation = { start: number; end: number; source: string };

/**
 * Escape characters that would change the value or syntax of a JavaScript template literal.
 *
 * @param {string} value Literal HTML or CSS text.
 * @returns {string} Template literal content that evaluates to the original text.
 */
function escapeTemplateText(value: string): string {
  return value
    .replace(
      /[\\`\r\u2028\u2029]|\$\{|[\uD800-\uDFFF]/gu,
      (character) => literalEscapes[character] ?? `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    )
    .replaceAll("\0", "\\u0000");
}

/**
 * Identify one eligible attribute value on one kind of element.
 *
 * @param {string} tag Generated element name.
 * @param {string} attr Attribute name.
 * @param {string} escapedValue HTML-escaped attribute value as written in the template.
 * @returns {string} Stable key shared by the module parser and template writer.
 */
export function templateAttributeKey(tag: string, attr: string, escapedValue: string): string {
  return JSON.stringify([tag, attr, escapedValue]);
}

/**
 * Insert a trusted generated expression into the JavaScript template.
 *
 * @param {string} expression Generated class reference or variant value expression.
 * @returns {string} A JavaScript template substitution.
 */
function substitution(expression: string): string {
  return "${" + expression + "}";
}

/**
 * Find the attribute value spans that use generated variant expressions.
 *
 * @param {RegExpExecArray} openingTag Complete opening tag and its offset in the template.
 * @param {string} tag Element name.
 * @param {AttributeAliases} aliases Generated expressions indexed by attribute key.
 * @returns {Generator<Interpolation>} Attribute substitutions in source order.
 */
function* attributeInterpolations(
  openingTag: RegExpExecArray,
  tag: string,
  aliases: AttributeAliases,
): Generator<Interpolation> {
  const attributes = /([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'[^']*'|[^\s>]+))?/g;
  attributes.lastIndex = tag.length + 1;
  for (let attribute = attributes.exec(openingTag[0]); attribute; attribute = attributes.exec(openingTag[0])) {
    const [, name, value] = attribute;
    if (value === undefined) continue;

    const expressions = aliases.get(templateAttributeKey(tag, name, value));
    if (!expressions?.length) continue;

    const end = openingTag.index + attribute.index + attribute[0].length - 1;
    yield { start: end - value.length, end, source: expressions.map(substitution).join(",") };
  }
}

/**
 * Find where scanning for element names can resume after a raw-text element.
 *
 * @param {string} markup Complete HTML template.
 * @param {string} tag Lowercase raw-text element name.
 * @param {number} offset Position immediately after the opening tag.
 * @returns {number} Start of the closing tag or end of the markup.
 */
function rawTextEnd(markup: string, tag: string, offset: number): number {
  if (tag === "plaintext") return markup.length;
  const closingTag = new RegExp(`</${tag}(?=[\\s/>])`, "gi");
  closingTag.lastIndex = offset;
  return closingTag.exec(markup)?.index ?? markup.length;
}

/**
 * Find element names and attribute values that refer to generated JavaScript bindings.
 *
 * @param {string} markup Complete HTML template.
 * @param {ReadonlyMap<string, string>} [tagAliases] Component class identifiers by element name.
 * @param {AttributeAliases} [attributeAliases] Generated variant expressions by attribute key.
 * @returns {Generator<Interpolation>} Template substitutions in source order.
 */
function* markupInterpolations(
  markup: string,
  tagAliases?: ReadonlyMap<string, string>,
  attributeAliases?: AttributeAliases,
): Generator<Interpolation> {
  if (!tagAliases?.size && !attributeAliases?.size) return;

  // Match whole tags and declarations so comments and quoted attribute values remain literal.
  const tags =
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>|<(\/?)([a-z][\w:.-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  for (let match = tags.exec(markup); match; match = tags.exec(markup)) {
    const [, closing, tag] = match;
    if (!tag) continue;

    const alias = tagAliases?.get(tag);
    if (alias && classIdentifier.test(alias)) {
      const start = match.index + 1 + closing.length;
      yield { start, end: start + tag.length, source: substitution(alias) };
    }

    if (closing) continue;
    if (attributeAliases?.size) yield* attributeInterpolations(match, tag, attributeAliases);

    const lowerTag = tag.toLowerCase();
    if (rawTextTags.has(lowerTag)) tags.lastIndex = rawTextEnd(markup, lowerTag, tags.lastIndex);
  }
}

/**
 * Write HTML or CSS as a JavaScript template literal with optional component bindings.
 *
 * @param {string} value HTML or CSS text as it should appear when evaluated.
 * @param {ReadonlyMap<string, string>} [tagAliases] Component class identifiers by element name.
 * @param {AttributeAliases} [attributeAliases] Generated variant expressions by attribute key.
 * @returns {string} Complete JavaScript template literal source.
 */
export function templateLiteral(
  value: string,
  tagAliases?: ReadonlyMap<string, string>,
  attributeAliases?: AttributeAliases,
): string {
  const parts = ["`"];
  let cursor = 0;
  for (const { start, end, source } of markupInterpolations(value, tagAliases, attributeAliases)) {
    parts.push(escapeTemplateText(value.slice(cursor, start)), source);
    cursor = end;
  }
  parts.push(escapeTemplateText(value.slice(cursor)), "`");
  return parts.join("");
}
