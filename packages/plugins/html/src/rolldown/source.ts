import type { ComponentAliases } from "../types/rolldown";
import { templateLiteral } from "../utils/source-template";
import { compactCss, rewriteCssValue } from "./css";

type SourceNode = { type: string; start: number; end: number } & Record<string, unknown>;
type Edit = { start: number; end: number; code: string };
type TemplateNode = SourceNode & {
  quasis: Array<SourceNode & { value: { cooked: string } }>;
  expressions: SourceNode[];
};
type TemplateKind = "HTML" | "CSS";

const sourceTemplate = /\/\* language=(HTML|CSS) \*\/\s*$/;
const previousCleanup = /^\s*\.trim\(\)(?:\s*\.replace\(\/>\\n \*\(\?=<\)\/g,\s*">"\s*\))?/u;
const dataAttribute = /\bdata-[a-z][a-z0-9-]*/gi;
const themeAttributes = new Set(["data-figma-theme", "data-figma-style-theme", "data-figma-modes"]);
const markupTag =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([a-z][\w:.-]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^<>"'])*>/gi;
const formattingWhitespace = /^[ \t\r\n\f]*[\r\n][ \t\r\n\f]*$/;
const whitespaceSensitiveTags = new Set(["pre", "desc", "text", "tspan", "textpath"]);
const rawTextTags = new Set(["script", "style", "textarea", "title"]);
const markupAttribute = /(\s+)([^\s="'<>/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;

/**
 * Creates deterministic short identifiers, reserving names already present in the source.
 * @param {Iterable<string>} names Original names to encode.
 * @param {string} prefix Namespace for the compact names.
 * @returns {ReadonlyMap<string, string>} Original names and their aliases.
 */
export function createAliases(names: Iterable<string>, prefix: string): ReadonlyMap<string, string> {
  const originals = new Set(names);
  const aliases = new Map<string, string>();
  let index = 0;
  for (const name of Array.from(originals).sort()) {
    let alias = prefix + (index++).toString(36);
    while (originals.has(alias)) alias = prefix + (index++).toString(36);
    aliases.set(name, alias.length > name.length ? name : alias);
  }
  return aliases;
}

/**
 * Finds generated data attribute names across HTML, CSS, and binding tables.
 * @param {Iterable<string>} sources Generated sources and runtime.
 * @returns {Set<string>} Compactable data attribute names.
 */
export function collectAttributes(sources: Iterable<string>): Set<string> {
  const names = new Set<string>();
  for (const source of sources) {
    for (const match of source.matchAll(dataAttribute)) {
      if (!themeAttributes.has(match[0])) names.add(match[0]);
    }
  }
  return names;
}

/**
 * Compacts the generated templates and updates enum and binding names in JavaScript.
 * @param {string} source JavaScript or TypeScript source.
 * @param {unknown} program Parsed module.
 * @param {ComponentAliases} aliases Build-wide identifier mappings.
 * @returns {Edit[]} Source edits from the original module.
 */
export function componentEdits(source: string, program: unknown, aliases: ComponentAliases): Edit[] {
  const edits: Edit[] = [];
  visit(program, (node) => {
    if (node.type === "TemplateLiteral") {
      const kind = sourceTemplate.exec(source.slice(Math.max(0, node.start - 80), node.start))?.[1] as
        | TemplateKind
        | undefined;
      if (kind) {
        const suffix = previousCleanup.exec(source.slice(node.end))?.[0];
        const code = compactTemplate(source, node as TemplateNode, kind, aliases);
        edits.push({ start: node.start, end: node.end + (suffix?.length ?? 0), code });
        return false;
      }
      const template = node as TemplateNode;
      if (!template.expressions.length) {
        const value = template.quasis[0].value.cooked;
        if (typeof value === "string") replaceLiteral(edits, node, value, rewriteLiteral(value, aliases));
      }
    }

    if (node.type === "Property" && isNode(node.key) && isNode(node.value)) {
      if ((node.key.value === "style" || node.key.name === "style") && typeof node.value.value === "string") {
        replaceLiteral(edits, node.value, node.value.value, compactCss(node.value.value, aliases.customProperties));
        return false;
      }
    }

    if (node.type === "TSEnumMember" && isNode(node.initializer)) {
      const { initializer } = node;
      if (typeof initializer.value === "string") {
        const alias = aliases.enumValues.get(initializer.value);
        if (alias) edits.push({ start: initializer.start, end: initializer.end, code: JSON.stringify(alias) });
        return false;
      }
    }

    if (node.type === "Literal" && typeof node.value === "string") {
      replaceLiteral(edits, node, node.value, rewriteLiteral(node.value, aliases));
    }
  });
  return edits;
}

/**
 * Records an edit only when a literal changes.
 * @param {Edit[]} edits Edits to add to.
 * @param {SourceNode} node Original literal's source position.
 * @param {string} value Original evaluated literal.
 * @param {string} replacement Replacement value.
 * @returns {void}
 */
function replaceLiteral(edits: Edit[], node: SourceNode, value: string, replacement: string): void {
  if (replacement !== value) {
    edits.push({ start: node.start, end: node.end, code: JSON.stringify(replacement) });
  }
}

/**
 * Rewrites known data attributes, selectors, and CSS values in generated bindings or runtime calls.
 * @param {string} value Original string literal.
 * @param {ComponentAliases} aliases Build-wide identifier mappings.
 * @returns {string} String literal with the matching identifiers rewritten.
 */
function rewriteLiteral(value: string, aliases: ComponentAliases): string {
  const attribute = aliases.attributes.get(value);
  if (attribute) return attribute;
  const property = aliases.customProperties.get(value);
  if (property) return property;
  const selector = value.replace(/(\[\s*)(data-[\w-]+)(?=[\]\s~|^$*=])/g, (match, opening: string, name: string) => {
    return aliases.attributes.has(name) ? opening + aliases.attributes.get(name) : match;
  });
  return rewriteCssValue(selector, aliases.customProperties);
}

/**
 * Compacts a marked template with its expressions represented as opaque placeholders.
 * @param {string} source Original module.
 * @param {TemplateNode} node Parsed template literal.
 * @param {TemplateKind} kind Embedded language.
 * @param {ComponentAliases} aliases Build-wide identifier mappings.
 * @returns {string} New JavaScript template literal.
 */
function compactTemplate(source: string, node: TemplateNode, kind: TemplateKind, aliases: ComponentAliases): string {
  let marker = "figmatic-expression-";
  while (node.quasis.some(({ value }) => value.cooked.includes(marker))) marker += "x";
  const template = node.quasis.reduce(
    (text, { value }, index) => text + value.cooked + (node.expressions[index] ? marker + index + "-end" : ""),
    "",
  );
  const compact =
    kind === "HTML"
      ? compactHtml(template, aliases)
      : compactCss(template, aliases.customProperties, aliases.attributes);
  return templateLiteral(compact).replace(new RegExp(marker + "(\\d+)-end", "g"), (_, index: string) => {
    const expression = node.expressions[Number(index)];
    return "${" + source.slice(expression.start, expression.end) + "}";
  });
}

/**
 * Compacts the spacing between generated tags and shortens their authored bindings.
 * @param {string} html Rendered HTML with placeholders for template expressions.
 * @param {ComponentAliases} aliases Build-wide identifier mappings.
 * @returns {string} Compact HTML with authored text and inline attributes preserved.
 */
function compactHtml(html: string, aliases: ComponentAliases): string {
  const source = html.trim();
  const parts: string[] = [];
  let end = 0;
  let preserveWhitespace = 0;
  let rawTextTag: string | undefined;
  for (const match of source.matchAll(markupTag)) {
    const [tag, closing, name] = match;
    const element = name?.toLowerCase();
    if (rawTextTag && (!closing || element !== rawTextTag)) continue;

    const content = source.slice(end, match.index);
    if (rawTextTag || preserveWhitespace || !formattingWhitespace.test(content)) parts.push(content);
    parts.push(compactTag(tag, name, closing, aliases));
    end = match.index + tag.length;

    if (!element || tag.endsWith("/>")) continue;
    if (whitespaceSensitiveTags.has(element)) preserveWhitespace += closing ? -1 : 1;
    if (rawTextTags.has(element)) rawTextTag = closing ? undefined : element;
  }
  return parts.join("") + source.slice(end);
}

/**
 * Removes indentation inside a tag and rewrites its authored bindings.
 * @param {string} tag Original HTML tag or markup declaration.
 * @param {string | undefined} name Element name when the token is a tag.
 * @param {string | undefined} closing Closing tag marker.
 * @param {ComponentAliases} aliases Build-wide identifier mappings.
 * @returns {string} Tag with compact attributes and closing delimiter.
 */
function compactTag(
  tag: string,
  name: string | undefined,
  closing: string | undefined,
  aliases: ComponentAliases,
): string {
  if (!name) return tag;
  const compact = tag
    .replace(/[ \t\r\n\f]+>$/, ">")
    .replace(/(["'])[ \t\r\n\f]+\/>$/, "$1/>")
    .replace(/[ \t\r\n\f]+\/>$/, " />");
  if (closing) return compact;
  return compact.replace(markupAttribute, (_, _spacing: string, attribute: string, value: string | undefined) => {
    const shortName = aliases.attributes.get(attribute) ?? attribute;
    if (value === undefined) return " " + shortName;
    return " " + shortName + "=" + rewriteMarkupValue(attribute, value, aliases);
  });
}

/**
 * Applies child enum aliases and inline CSS property aliases to a markup attribute value.
 * @param {string} name Original markup attribute name.
 * @param {string} value Original markup attribute value, including any quotes.
 * @param {ComponentAliases} aliases Build-wide identifier mappings.
 * @returns {string} Rewritten markup attribute value.
 */
function rewriteMarkupValue(name: string, value: string, aliases: ComponentAliases): string {
  if (name === "data-figma-instance") {
    const label = value.slice(1, -1).replace(/&(?:amp|quot|lt|gt|#39);/g, (entity) => {
      return { "&amp;": "&", "&quot;": '"', "&lt;": "<", "&gt;": ">", "&#39;": "'" }[entity] ?? entity;
    });
    const alias = aliases.enumValues.get(label);
    return alias ? value[0] + alias + value.at(-1) : value;
  }
  if (name === "style" || name.startsWith("data-figma-paint-") || ["fill", "stroke", "stop-color"].includes(name)) {
    const quote = value[0];
    const quoted = quote === '"' || quote === "'";
    const css = quoted ? value.slice(1, -1) : value;
    const decoded = css.replace(/&(?:quot|#34|#x22);/gi, '"').replace(/&(?:apos|#39|#x27);/gi, "'");
    const optimized =
      name === "style"
        ? compactCss(decoded, aliases.customProperties)
        : rewriteCssValue(decoded, aliases.customProperties);
    if (!quoted) return optimized;
    const escaped = quote === '"' ? optimized.replaceAll('"', "&quot;") : optimized.replaceAll("'", "&#39;");
    return quote + escaped + quote;
  }
  return value;
}

/**
 * Checks whether a value has the parsed source node shape.
 * @param {unknown} value Candidate parser result.
 * @returns {boolean} Whether the value is a positioned AST node.
 */
function isNode(value: unknown): value is SourceNode {
  return typeof value === "object" && value !== null && "type" in value && "start" in value && "end" in value;
}

/**
 * Visits only AST children, skipping parser metadata and literal values.
 * @param {unknown} node Root node or list of children.
 * @param {(node: SourceNode) => boolean | void} visitor Returns false to skip a node's children.
 * @returns {void}
 */
function visit(node: unknown, visitor: (node: SourceNode) => boolean | void): void {
  if (Array.isArray(node)) {
    node.forEach((child) => visit(child, visitor));
  } else if (isNode(node) && visitor(node) !== false) {
    Object.values(node).forEach((child) => visit(child, visitor));
  }
}
