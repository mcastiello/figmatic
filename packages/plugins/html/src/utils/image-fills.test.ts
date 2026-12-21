import { Figmatic, NodeType, PaintType } from "@mcastiello/figmatic";
import { createHtmlPlugin } from "..";
import { hasImageFills, imageFillReference, resolveImageFills } from "./image-fills";

test("resolves generated references only to safe raster data URLs", () => {
  const match = "Mixed_Ref:1";
  const valid = "data:image/png;base64,iVBORw0KGgo=";
  const css = [
    `background: ${imageFillReference(match)} center / contain, ${imageFillReference("missing")};`,
    `background: ${imageFillReference("invalid")}, ${imageFillReference("svg")};`,
    "color: var(--figma-theme-color, red);",
  ].join("\n");
  const images = new Map([
    [match, valid],
    ["invalid", `${valid}\n`],
    ["svg", "data:image/svg+xml;base64,PHN2Zy8+"],
  ]);

  const resolved = resolveImageFills(css, images);
  expect(hasImageFills(css)).toBe(true);
  expect(hasImageFills(resolved)).toBe(false);
  expect(resolved).toBe(
    `background: url("${valid}") center / contain, none;\nbackground: none, none;\ncolor: var(--figma-theme-color, red);`,
  );
});

test("downloads selected raster data once and embeds it in generated layered backgrounds", async () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==";
  const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
  const image = (imageRef: string, scaleMode: string) => ({ type: PaintType.Image, imageRef, scaleMode });
  const shape = (id: string, fills: object[]) => ({ id, name: id, type: NodeType.Rectangle, fills });
  const assetUrl = "https://assets.example.test/raster.png?signature=temporary";
  const nodes = [
    shape("cover", [{ type: PaintType.Solid, color: { r: 1, g: 0, b: 0, a: 1 } }, image("shared", "FILL")]),
    shape("contain", [image("shared", "FIT")]),
    shape("tile", [image("shared", "TILE")]),
    shape("crop", [
      {
        ...image("shared", "STRETCH"),
        imageTransform: [
          [0.5, 0, 0.125],
          [0, 0.5, 0.25],
        ],
      },
    ]),
    shape("insecure", [image("insecure", "FILL")]),
    shape("unsupported", [image("svg", "FILL")]),
  ];
  const file = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "selected",
          name: "Selected",
          type: NodeType.Canvas,
          children: [{ id: "component", name: "Raster", type: NodeType.Component, children: nodes }],
        },
        {
          id: "unselected",
          name: "Excluded",
          type: NodeType.Canvas,
          children: [shape("excluded", [image("excluded", "FILL")])],
        },
      ],
    },
    components: { component: { name: "Raster", description: "" } },
  };
  const manifestUrl = "https://api.figma.com/v1/files/test-raster/images";
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const fetch = jest.fn(async (url: string) => {
    if (url === "https://api.figma.com/v1/files/test-raster") return { ok: true, json: async () => file };
    if (url.includes("/variables/")) return { ok: false };
    if (url === manifestUrl) {
      return {
        ok: true,
        json: async () => ({
          meta: {
            images: {
              shared: assetUrl,
              excluded: "https://assets.example.test/excluded.png",
              insecure: "http://assets.example.test/insecure.png",
              svg: "https://assets.example.test/unsupported.svg",
            },
          },
        }),
      };
    }
    if (url === assetUrl) {
      return {
        ok: true,
        headers: { get: (): string => "image/png" },
        arrayBuffer: async () => bytes.buffer,
      };
    }
    if (url === "https://assets.example.test/unsupported.svg") {
      return { ok: true, headers: { get: (): string => "image/svg+xml" } };
    }
    throw new Error("Unexpected image request.");
  });
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetch });

  try {
    await Figmatic.load("test-raster", "fixture-token", ["Selected"]);
    Figmatic.registerExportPlugin(createHtmlPlugin(), "raster-test");
    const files = await Figmatic.generateExport("raster-test");
    const code = files["selected/raster.ts"];
    const css = files["tokens.css"];
    const url = `url("data:image/png;base64,${png}")`;
    expect(code).toContain(`${url} center / cover no-repeat, #ff0000`);
    expect(code).toContain(`${url} center / contain no-repeat`);
    expect(code).toContain(`${url} left top / auto repeat`);
    expect(code).toContain(`${url} 25% 50% / 200% 200% no-repeat`);
    expect(code).toContain("background: none center / cover no-repeat;");
    expect(code).not.toContain("signature=temporary");
    expect(hasImageFills(code)).toBe(false);
    expect(css).not.toContain("data:image");
    expect(hasImageFills(css)).toBe(false);
    expect(fetch).toHaveBeenCalledWith(
      manifestUrl,
      expect.objectContaining({ headers: { "X-Figma-Token": "fixture-token" } }),
    );
    expect(fetch).toHaveBeenCalledWith(assetUrl, { credentials: "omit", redirect: "error" });
    expect(fetch.mock.calls.filter(([url]) => url === assetUrl)).toHaveLength(1);
    expect(fetch.mock.calls.every(([url]) => !url.includes("excluded.png") && !url.includes("insecure.png"))).toBe(
      true,
    );
    await Figmatic.generateExport("raster-test");
    expect(fetch.mock.calls.filter(([url]) => url === manifestUrl)).toHaveLength(1);
  } finally {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    Figmatic.clear();
  }
});
