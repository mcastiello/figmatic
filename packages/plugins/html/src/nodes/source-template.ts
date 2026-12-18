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

function escapeTemplateText(value: string): string {
  return value
    .replace(
      /[\\`\r\u2028\u2029]|\$\{|[\uD800-\uDFFF]/gu,
      (character) => literalEscapes[character] ?? `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    )
    .replaceAll("\0", "\\u0000");
}

export function templateLiteral(value: string, tagAliases?: ReadonlyMap<string, string>): string {
  if (!tagAliases?.size) return `\`${escapeTemplateText(value)}\``;

  // Match whole tags so tag-shaped strings in attribute values and comments stay literal.
  const markup =
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>|<(\/?)([a-z][\w:.-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  const parts: string[] = [];
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = markup.exec(value)) !== null) {
    const [, closing, tag] = match;
    if (!tag) continue;

    const alias = tagAliases.get(tag);
    if (alias && classIdentifier.test(alias)) {
      const position = match.index + 1 + closing.length;
      parts.push(escapeTemplateText(value.slice(start, position)), `\${${alias}}`);
      start = position + tag.length;
    }

    const lowerTag = tag.toLowerCase();
    if (!closing && rawTextTags.has(lowerTag)) {
      const end = new RegExp(`</${lowerTag}(?=[\\s/>])`, "gi");
      end.lastIndex = markup.lastIndex;
      markup.lastIndex = lowerTag === "plaintext" ? value.length : (end.exec(value)?.index ?? value.length);
    }
  }

  parts.push(escapeTemplateText(value.slice(start)));
  return `\`${parts.join("")}\``;
}
