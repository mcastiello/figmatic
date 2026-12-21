import { NodeType, TextAlignHorizontal, type TextNode, type TypeStyle } from "@mcastiello/figmatic";
import { NodeParser } from "./node-parser";
import { TextParser } from "./text-parser";

test("parses saved typography into a named CSS rule", () => {
  const definition = { fontFamily: "Body Sans", fontSize: 20, fontWeight: 600, fontStyle: "Italic" } as TypeStyle;

  expect(TextParser.parseSavedStyle("Body Large", definition)).toEqual({
    markup: { tag: "style", attributes: { id: "body-large" } },
    styles: {
      name: "body-large",
      rules: { "font-family": '"Body Sans"', "font-size": "1.25rem", "font-weight": "600", "font-style": "italic" },
    },
  });
});

test("renders escaped text runs with local typography and an editable name", async () => {
  const source = {
    id: "caption",
    name: "Caption",
    type: NodeType.Text,
    content: "A<\nB",
    definition: {
      style: { fontSize: 16 },
      characterStyleOverrides: [0, 1, 1, 0],
      styleOverrideTable: {
        1: { fontSize: 24, fontWeight: 600, textAlignHorizontal: TextAlignHorizontal.Right },
      },
    },
    children: [],
  } as unknown as TextNode;
  const parsed = await new TextParser().parse(source);
  const { element } = NodeParser.renderLayer(source, undefined, parsed, { renderable: true });

  TextParser.renderText(element, source, parsed);

  expect(element.tag).toBe("span");
  expect(element.content).toBe("A&lt;\nB");
  expect(element.styles).toMatchObject({ "font-size": "1rem", "white-space": "pre-wrap" });
  expect(element.text).toEqual({ label: "Caption", value: "A<\nB", target: "text", nodeId: "caption" });
  expect(element.textRuns).toEqual([
    { content: "A", styles: {} },
    { content: "&lt;&#10;", styles: { "font-size": "1.5rem", "font-weight": "600" } },
    { content: "B", styles: {} },
  ]);
});

test("generates text accessors for the same reactive attribute", () => {
  const [source] = TextParser.sourceAccessors("caption", "data-caption");

  expect(source).toContain("get caption(): string | undefined");
  expect(source).toContain('return this.getTextValue("data-caption");');
  expect(source).toContain("set caption(value: string | null | undefined)");
  expect(source).toContain('this.setTextValue("data-caption", value);');
});
