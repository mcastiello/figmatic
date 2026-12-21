import type { TemplateElement } from "../types";
import { parseExportedSvg } from "./exported-svg";

const namespace = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==";

function descendants(element: TemplateElement): TemplateElement[] {
  return [element, ...element.children.flatMap(descendants)];
}

test("preserves SVG geometry, source IDs, definition references, and supported paint values", () => {
  const tree = parseExportedSvg(`<?xml version="1.0" encoding="UTF-8"?>
    <svg ${namespace} width="12.5rem" height="100%" viewBox="1 2 25.5 31" preserveAspectRatio="xMidYMid meet">
      <defs>
        <path id="shape" d="M1 2L5 6Z" />
        <linearGradient id="gradient" gradientTransform="matrix(1 0 0 1 4.5 6)" gradientUnits="userSpaceOnUse">
          <stop offset="60%" stop-color="#f0127a" stop-opacity=".85" />
        </linearGradient>
        <clipPath id="clip"><use xlink:href="#shape" /></clipPath>
        <mask id="mask" style="mask-type:luminance"><rect width="25.5" height="31" fill="white" /></mask>
        <filter id="shadow" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="blur" />
        </filter>
      </defs>
      <g data-node-id="I12:30;54:88" filter="url('#shadow')" clip-path="url( #clip )"
        mask="url(#mask)" style="mix-blend-mode:multiply;isolation:isolate">
        <path d="M0 0C1 2 3 4 5 6Z" fill="#ffff00" stroke="#abcdef"
          style="fill: url(#gradient) red; stroke: color(srgb 0.1 0.2 0.3); stroke-width: 1.5" />
      </g>
    </svg>`);
  expect(tree?.attributes).toMatchObject({
    width: "12.5rem",
    height: "100%",
    viewBox: "1 2 25.5 31",
    preserveAspectRatio: "xMidYMid meet",
  });
  const [, group] = tree?.children ?? [];
  expect(group?.attributes).toEqual({
    "data-node-id": "I12:30;54:88",
    filter: "url(#shadow)",
    "clip-path": "url(#clip)",
    mask: "url(#mask)",
  });
  expect(group?.styles).toEqual({ "mix-blend-mode": "multiply", isolation: "isolate" });
  expect(group?.children[0]?.attributes).toEqual({
    d: "M0 0C1 2 3 4 5 6Z",
    fill: "url(#gradient) red",
    stroke: "color(srgb 0.1 0.2 0.3)",
    "stroke-width": "1.5",
  });
  const nodes = descendants(tree!);
  expect(nodes.find(({ tag }) => tag === "use")?.attributes["xlink:href"]).toBe("#shape");
  expect(nodes.find(({ tag }) => tag === "stop")?.attributes["stop-color"]).toBe("#f0127a");
  expect(nodes.find(({ tag }) => tag === "mask")?.attributes["mask-type"]).toBe("luminance");
  expect(nodes.find(({ tag }) => tag === "feGaussianBlur")?.attributes.stdDeviation).toBe("3");
});

test("discards active nodes, external or dangling URLs, and unsafe inline declarations", () => {
  const tree = parseExportedSvg(`
    <svg ${namespace} onload="alert(1)" xmlns:other="http://www.w3.org/1999/xhtml">
      <script>throw new Error('injected')</script>
      <style>@import url(https://example.test/stylesheet);</style>
      <foreignObject><other:img src="https://example.test/pixel" /></foreignObject>
      <animate attributeName="href" to="javascript:alert(1)" />
      <a href="javascript:alert(1)"><path d="M0 0Z" /></a>
      <image href="https://example.test/pixel.png" />
      <use href="#external-page-id" />
      <path d="M0 0Z" onmouseover="alert(1)" xml:base="https://example.test/"
        fill="url(#absent) red" mask="url(https://example.test/mask)" marker-start="url(#absent)"
        style="background:url(https://example.test/);stroke:url(javascript:alert(1));filter:url(https://example.test/filter);
          opacity:.75;mix-blend-mode:multiply; isolation:url(https://example.test/)" />
    </svg>`);
  expect(tree?.attributes.onload).toBeUndefined();
  expect(tree?.children.map(({ tag }) => tag)).toEqual(["g", "image", "use", "path"]);
  expect(tree?.children[0].attributes).toEqual({});
  expect(tree?.children[0].children[0].tag).toBe("path");
  expect(tree?.children[1].attributes.href).toBeUndefined();
  expect(tree?.children[2].attributes.href).toBeUndefined();
  expect(tree?.children[3].attributes).toEqual({ d: "M0 0Z", fill: "red", opacity: ".75" });
  expect(tree?.children[3].styles).toEqual({ "mix-blend-mode": "multiply" });
});

test("keeps embedded raster content and rejects SVG payloads even when labelled PNG", () => {
  const raster = `data:image/png;base64,${png}`;
  const spoofed = `data:image/png;base64,${btoa("<svg><script>alert(1)</script></svg>")}`;
  const tree = parseExportedSvg(`<svg ${namespace}>
    <image id="valid" xlink:href="${raster}" />
    <image href="${spoofed}" />
    <image href="data:image/svg+xml;base64,${btoa("<svg/>")}" />
    <image href="data:image/png;base64,invalid***" />
    <feImage href="#valid" />
  </svg>`);

  expect(tree?.children[0].attributes["xlink:href"]).toBe(raster);
  expect(tree?.children.slice(1, 4).map(({ attributes }) => attributes.href)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  expect(tree?.children[4].attributes.href).toBe("#valid");
});

test("escapes visual text and permits safe SVG text spans without changing their order", () => {
  const tree = parseExportedSvg(`<svg ${namespace}>
    <title>Figma &lt;icon&gt; &amp; text</title>
    <text>Start <tspan fill="red">Middle</tspan> <![CDATA[<& End]]></text>
  </svg>`);
  expect(tree?.children[0].content).toBe("Figma &lt;icon&gt; &amp; text");
  expect(tree?.children[1].content).toBe("Start ");
  expect(tree?.children[1].children.map(({ tag, content }) => [tag, content])).toEqual([
    ["tspan", "Middle"],
    ["tspan", " "],
    ["tspan", "&lt;&amp; End"],
  ]);
});

test.each([
  "<svg><g></svg>",
  "<svg><g/></svg><svg/>",
  "<div/>",
  '<x:svg xmlns:x="http://www.w3.org/1999/xhtml" />',
  '<!DOCTYPE svg [<!ENTITY example "unexpected">]><svg><text>&example;</text></svg>',
])("rejects malformed, non-SVG or DTD documents", (source) => {
  expect(parseExportedSvg(source)).toBeUndefined();
});
