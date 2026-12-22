import { SaxesParser, type SaxesTagNS } from "saxes";
import type { TemplateElement } from "../types";
import { escapeHtml } from "./variant-attribute";

const svgNamespace = "http://www.w3.org/2000/svg";
const xlinkNamespace = "http://www.w3.org/1999/xlink";
const xmlNamespace = "http://www.w3.org/XML/1998/namespace";
const xmlnsNamespace = "http://www.w3.org/2000/xmlns/";

const elements = new Set(
  (
    "svg g defs symbol use path rect circle ellipse line polyline polygon image pattern marker " +
    "linearGradient radialGradient stop clipPath mask filter " +
    "feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap " +
    "feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode " +
    "feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence " +
    "title desc text tspan textPath"
  ).split(" "),
);
const referenceElements = new Set([
  "use",
  "image",
  "feImage",
  "linearGradient",
  "radialGradient",
  "pattern",
  "textPath",
]);
const textElements = new Set(["title", "desc", "text", "tspan", "textPath"]);
const textOnlyElements = new Set(["title", "desc"]);

const geometryAttributes = new Set(
  (
    "x y x1 y1 x2 y2 z dx dy width height viewBox preserveAspectRatio preserveAlpha d points pathLength rx ry " +
    "r cx cy fx fy fr transform gradientTransform gradientUnits spreadMethod clipPathUnits maskUnits maskContentUnits " +
    "patternTransform patternUnits patternContentUnits filterUnits primitiveUnits in in2 result type operator " +
    "stdDeviation edgeMode kernelMatrix kernelUnitLength baseFrequency numOctaves seed stitchTiles scale radius " +
    "k1 k2 k3 k4 offset values tableValues slope intercept amplitude exponent divisor bias targetX targetY order " +
    "mode surfaceScale diffuseConstant specularConstant specularExponent limitingConeAngle azimuth elevation " +
    "pointsAtX pointsAtY pointsAtZ xChannelSelector yChannelSelector markerUnits markerWidth markerHeight refX refY " +
    "orient startOffset lengthAdjust method spacing rotate textLength focusable"
  ).split(" "),
);
const presentationAttributes = new Set(
  (
    "opacity display visibility overflow stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity " +
    "stroke-dasharray stroke-dashoffset fill-opacity fill-rule clip-rule stop-opacity flood-opacity mask-type " +
    "color-interpolation color-interpolation-filters vector-effect shape-rendering image-rendering text-rendering " +
    "paint-order text-anchor text-decoration font-family font-size font-style font-weight letter-spacing " +
    "dominant-baseline alignment-baseline baseline-shift direction unicode-bidi"
  ).split(" "),
);
const paintAttributes = new Set(["fill", "stroke", "color", "stop-color", "flood-color", "lighting-color"]);
const referenceAttributes = new Set(["clip-path", "filter", "mask", "marker-start", "marker-mid", "marker-end"]);
const blendModes = new Set(
  (
    "normal multiply screen overlay darken lighten color-dodge color-burn hard-light soft-light difference " +
    "exclusion hue saturation color luminosity plus-darker plus-lighter"
  ).split(" "),
);
const fragmentId = /^[-\w:.]+$/;
const localUrl = /^url\(\s*(["']?)#([-\w:.]+)\1\s*\)(?:\s+(.+))?$/i;
const colorValue =
  /^(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|[a-z-]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([\w\s.,%+/-]+\))$/i;
const plainValue = /^[\w\s.,%+()-]+$/;
const fontFamily = /^[\w\s.,'"-]+$/;

/**
 * Validates the base64 encoding and image signature of an embedded raster resource.
 * @param {string} value The SVG image reference.
 * @returns {string | undefined} A normalized data URL when the image format and signature match.
 */
function embeddedRaster(value: string): string | undefined {
  const match = /^data:(image\/(?:png|jpeg|gif|webp|avif|bmp));base64,([\da-z+/=\s]+)$/i.exec(value);
  if (!match) return;
  const mime = match[1].toLowerCase();
  const encoded = match[2].replace(/\s/g, "");
  if (!encoded || encoded.length % 4 !== 0 || !/^[\da-z+/]+={0,2}$/i.test(encoded)) return;

  const header = atob(encoded.slice(0, 40));
  const signature: Record<string, boolean> = {
    "image/png": header.startsWith("\x89PNG\r\n\x1a\n"),
    "image/jpeg": header.startsWith("\xff\xd8\xff"),
    "image/gif": /^GIF8[79]a/.test(header),
    "image/webp": header.startsWith("RIFF") && header.slice(8, 12) === "WEBP",
    "image/avif": header.slice(4, 8) === "ftyp" && /avi[fs]/.test(header.slice(8)),
    "image/bmp": header.startsWith("BM"),
  };
  if (signature[mime]) return `data:${mime};base64,${encoded}`;
}

/**
 * Filters a presentation attribute or inline style declaration before inline SVG rendering.
 * @param {string} name The SVG presentation property.
 * @param {string} value The authored value.
 * @returns {string | undefined} An allowed value with local resource references normalized.
 */
function safePresentation(name: string, value: string): string | undefined {
  if (paintAttributes.has(name) || referenceAttributes.has(name)) {
    const reference = localUrl.exec(value);
    if (reference) {
      const [, , id, fallback] = reference;
      if (!fallback) return `url(#${id})`;
      if (paintAttributes.has(name) && colorValue.test(fallback)) return `url(#${id}) ${fallback}`;
      return;
    }
    if (paintAttributes.has(name) ? colorValue.test(value) : value === "none") return value;
  } else if (presentationAttributes.has(name)) {
    if ((name === "font-family" ? fontFamily : plainValue).test(value)) return value;
  }
}

/**
 * Converts a supported XML element into renderable SVG markup and filters its attributes.
 * @param {SaxesTagNS} tag The namespace-aware XML tag.
 * @param {boolean} root Whether the tag is the root SVG element.
 * @returns {TemplateElement} The sanitized SVG element ready to receive children.
 */
function makeElement(tag: SaxesTagNS, root: boolean): TemplateElement {
  // Remove links while retaining the geometry that was grouped inside them.
  const name = tag.local === "a" ? "g" : tag.local;
  const element: TemplateElement = { key: name, tag: name, attributes: {}, styles: {}, content: "", children: [] };
  const { attributes, styles } = element;
  let inlineStyle: string | undefined;

  for (const attribute of Object.values(tag.attributes)) {
    const { uri, local } = attribute;
    const value = attribute.value.trim();
    if (uri === xmlnsNamespace) {
      if (root && attribute.name === "xmlns" && value === svgNamespace) attributes.xmlns = value;
      if (root && attribute.name === "xmlns:xlink" && value === xlinkNamespace) attributes["xmlns:xlink"] = value;
      continue;
    }
    if (uri === xmlNamespace && local === "space" && /^(default|preserve)$/.test(value)) {
      attributes["xml:space"] = value;
      continue;
    }
    if (local === "href" && (uri === "" || uri === xlinkNamespace) && referenceElements.has(name)) {
      const href =
        value.startsWith("#") && fragmentId.test(value.slice(1))
          ? value
          : name === "image" || name === "feImage"
            ? embeddedRaster(value)
            : undefined;
      if (href) attributes[uri === xlinkNamespace ? "xlink:href" : "href"] = href;
      continue;
    }
    if (uri) continue;

    if (local === "style") inlineStyle = value;
    else if (local === "id" && fragmentId.test(value)) attributes.id = value;
    else if (local === "data-node-id" && /^[-\w:;.]+$/.test(value)) attributes[local] = value;
    else if (geometryAttributes.has(local) && plainValue.test(value)) attributes[local] = value;
    else {
      const presentation = safePresentation(local, value);
      if (presentation !== undefined) attributes[local] = presentation;
    }
  }

  for (const declaration of inlineStyle?.split(";") ?? []) {
    const separator = declaration.indexOf(":");
    if (separator === -1) continue;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim();
    if (property === "mix-blend-mode" && blendModes.has(value)) styles[property] = value;
    else if (property === "isolation" && (value === "auto" || value === "isolate")) styles[property] = value;
    else {
      const presentation = safePresentation(property, value);
      if (presentation !== undefined) attributes[property] = presentation;
    }
  }

  return element;
}

/**
 * Clears resource references whose IDs were absent or removed during filtering.
 * @param {readonly TemplateElement[]} elements The sanitized SVG elements.
 * @returns {void}
 */
function removeDanglingReferences(elements: readonly TemplateElement[]): void {
  const ids = new Set(elements.flatMap(({ attributes }) => (attributes.id ? [attributes.id] : [])));
  for (const { attributes } of elements) {
    for (const [name, value] of Object.entries(attributes)) {
      if ((name === "href" || name === "xlink:href") && value.startsWith("#") && !ids.has(value.slice(1))) {
        delete attributes[name];
      }
      const reference = localUrl.exec(value);
      if (reference && !ids.has(reference[2])) {
        if (reference[3]) attributes[name] = reference[3];
        else delete attributes[name];
      }
    }
  }
}

/**
 * Parses Figma's downloaded SVG into markup for an inline component template.
 * @param {string} source The downloaded SVG document.
 * @returns {TemplateElement | undefined} The sanitized SVG tree when the document is valid and supported.
 */
export function parseExportedSvg(source: string): TemplateElement | undefined {
  const parser = new SaxesParser({ xmlns: true });
  const stack: (TemplateElement | undefined)[] = [];
  const parsed: TemplateElement[] = [];
  let root: TemplateElement | undefined;
  let failed = false;

  parser.on("doctype", () => {
    failed = true;
  });
  parser.on("error", () => {
    failed = true;
  });
  parser.on("opentag", (tag) => {
    if (failed) return;
    const parent = stack.at(-1);
    const top = !stack.length;
    const svgTag = tag.uri === "" || tag.uri === svgNamespace;
    const supported = svgTag && (elements.has(tag.local) || tag.local === "a");
    if (top && (!supported || tag.local !== "svg" || root)) {
      failed = true;
      return;
    }
    if (!supported || (!top && (!parent || textOnlyElements.has(parent.tag)))) {
      stack.push(undefined);
      return;
    }

    const element = makeElement(tag, top);
    parsed.push(element);
    if (parent) parent.children.push(element);
    else root = element;
    stack.push(element);
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  /**
   * Adds escaped text to the current supported text element in document order.
   * @param {string} value The text or CDATA value reported by the XML parser.
   * @returns {void}
   */
  const addText = (value: string) => {
    const element = stack.at(-1);
    if (failed || !element || !textElements.has(element.tag)) return;
    const content = escapeHtml(value);
    if (!element.children.length) element.content += content;
    else element.children.push({ key: "tspan", tag: "tspan", attributes: {}, styles: {}, content, children: [] });
  };
  parser.on("text", addText);
  parser.on("cdata", addText);

  try {
    parser.write(source).close();
  } catch {
    return;
  }
  if (failed || !root) return;

  removeDanglingReferences(parsed);
  return root;
}
