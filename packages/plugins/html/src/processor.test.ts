import {
  BlendMode,
  NodeStyles,
  NodeStylesCollection,
  PaintType,
  StyleType,
  type TypeStyle,
} from "@mcastiello/figmatic";
import { HtmlProcessor } from "./processor";

afterEach(() => {
  NodeStyles.clear();
  NodeStylesCollection.clear();
});

test("emits shared styles for saved typography with available definitions", async () => {
  const caption = {
    id: "caption",
    key: "caption",
    name: "Caption",
    description: "",
    remote: false,
    styleType: StyleType.Text,
  };
  NodeStylesCollection.set("caption", caption);
  NodeStylesCollection.set("missing", { ...caption, id: "missing" });
  NodeStylesCollection.set("background", {
    ...caption,
    id: "background",
    name: "Background",
    styleType: StyleType.Fill,
  });
  NodeStyles.set("caption", { fontFamily: "Inter", fontSize: 24 } as TypeStyle);
  NodeStyles.set("background", {
    type: PaintType.Solid,
    blendMode: BlendMode.Normal,
    color: { r: 1, g: 1, b: 1, a: 1 },
  });

  await expect(new HtmlProcessor().generateStyles()).resolves.toEqual([
    {
      name: "caption",
      content: [
        '<style id="caption">',
        "  .caption {",
        '    font-family: "Inter";',
        "    font-size: 1.5rem;",
        "  }",
        "</style>",
      ].join("\n"),
    },
  ]);
});
