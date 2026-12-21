import { NodeType, type FrameNode } from "@mcastiello/figmatic";
import { NodeParser } from "./node-parser";

test("parses a layer's authored size and modes and applies placement within its parent", async () => {
  const parent = {
    id: "parent",
    type: NodeType.Frame,
    definition: {},
    children: [],
  } as unknown as FrameNode;
  const panel = {
    id: "panel",
    name: "Quote Panel",
    type: NodeType.Frame,
    definition: {
      size: { x: 160, y: 32 },
      relativeTransform: [
        [1, 0, 24],
        [0, 1, 16],
      ],
      explicitVariableModes: { density: "compact" },
    },
    children: [],
    parent,
  } as unknown as FrameNode;

  const parsed = await new NodeParser<NodeType.Frame>().parse(panel);
  const { element, placement } = NodeParser.renderLayer(panel, parent, parsed, {
    renderable: true,
    instancePaint: true,
    instanceStyle: true,
  });

  expect(parsed.markup).toEqual({
    tag: "div",
    attributes: { class: "quote-panel", "data-figma-modes": "density-compact" },
  });
  expect(placement).toEqual({ position: "absolute", left: "1.5rem", top: "1rem" });
  expect(element.styles).toMatchObject({ width: "10rem", height: "2rem", ...placement });
  expect(element.attributes).toMatchObject({ "data-figma-layer": "panel", "data-figma-style-id": "panel" });

  const root = NodeParser.renderLayer(panel, undefined, parsed, { renderable: true });
  expect(root.placement).toEqual({});
  expect(root.element.styles.position).toBe("relative");
  expect(root.element.styles.left).toBeUndefined();
});

test("communicates Hug and Fill to the root of a mounted instance", () => {
  expect(
    NodeParser.instanceSizing({ width: "fit-content", height: "auto" }, { height: "auto", "align-self": "stretch" }),
  ).toEqual({ "--figmatic-instance-width": "fit-content", "--figmatic-instance-height": "100%" });

  expect(NodeParser.instanceSizing({ width: "8rem" }, {})).toEqual({
    "--figmatic-instance-width": "100%",
    "--figmatic-instance-height": "initial",
  });
});
