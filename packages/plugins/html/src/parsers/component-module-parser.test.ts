import { ComponentRegistry } from "../component-registry";
import { HtmlCode, type ComponentTarget, type PreparedComponent } from "../types";
import { ComponentModuleParser } from "./component-module-parser";

test("writes keyed declarations, defaults, and references to a child on a different page", () => {
  const target: ComponentTarget = {
    id: "badge",
    name: "Badge",
    module: "widgets/badge.ts",
    tag: "ui-badge",
    className: "Badge",
    isSet: true,
  };
  const child: ComponentTarget = {
    id: "photo",
    name: "Photo",
    module: "shared/photo.ts",
    tag: "ui-photo",
    className: "Photo",
    isSet: false,
  };
  const defaults = new Map([["Size", ["Large"]]]);
  const prepared: PreparedComponent = {
    target,
    templates: [],
    template: {
      html: "<ui-photo></ui-photo>",
      css: "@scope (ui-badge) {}",
      instances: [],
      texts: [],
    },
    plan: { defaults, options: [{ Size: ["Large"] }], storyBaselines: [0] },
    selectors: undefined,
    dimensions: new Map([["Size", new Set(["Large", "Small"])]]),
    defaults,
    children: new Map([["Thumbnail", new Set([child])]]),
    snapshotImports: new Set(),
    instanceVariants: new Map(),
    instanceTags: new Set([child.tag]),
    variantAttributes: new Map([["Size", "data-figma-variant-size"]]),
  };

  const parsed = new ComponentModuleParser().parse("Badge", prepared, new ComponentRegistry(), () => undefined);

  expect(parsed.markup).toEqual({ tag: "ui-badge", content: "<ui-photo></ui-photo>" });
  expect(parsed.code?.[HtmlCode.Module]).toEqual(["widgets/badge.ts"]);
  expect(parsed.code?.[HtmlCode.Imports]).toEqual(
    expect.arrayContaining([
      'import $manifest from "../../../package.json" with { type: "json" };',
      'import { Photo } from "../shared/photo.js";',
    ]),
  );
  expect(parsed.code?.[HtmlCode.Declarations].join("\n")).toContain("enum BadgeSizeValue");
  expect(parsed.code?.[HtmlCode.Declarations].join("\n")).toContain("[BadgeChildName.Thumbnail]: () => [Photo]");
  expect(parsed.code?.[HtmlCode.Defaults].join("\n")).toContain("[BadgeVariantType.Size]: [BadgeSizeValue.Large]");
  expect(parsed.code?.[HtmlCode.Html][0]).toContain("<${Photo}></${Photo}>");
  expect(parsed.code?.[HtmlCode.Css][0]).toContain("@scope (${$tag})");
});
