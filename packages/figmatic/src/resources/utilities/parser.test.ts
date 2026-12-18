import { TokensCollection } from "../tokens-collection";
import { NodesCollection } from "../nodes-collection";
import { ComponentsCollection } from "../components-collection";
import { CollectionParser } from "./parser";
import {
  ConnectorNode,
  EmbedNode,
  InstanceNode,
  LinkUnfurlNode,
  ShapeWithTextNode,
  SliceNode,
  StickyNode,
  TableCellNode,
  TableNode,
  TextNode,
  TextPathNode,
  TransformGroupNode,
  UnknownNode,
  WidgetNode,
} from "../../nodes";
import { NodeType } from "../../types";
import { ColorValue } from "../parse";
import { figmaFile, tokensFile } from "../../types/mock";
import { NodeStylesCollection } from "./maps";

describe("Parser", () => {
  beforeEach(() => {
    NodesCollection.clear();
    TokensCollection.clear();
    ComponentsCollection.clear();
  });

  test("Parse Nodes", () => {
    CollectionParser.parseNodes(figmaFile.document);

    expect(NodesCollection.get<TextNode>("text-1")?.content).toEqual("Test");
    expect(NodesCollection.get<InstanceNode>("instance-1")?.component?.id).toEqual("component-1");
    expect(NodesCollection.get("graphic-2")?.type).toEqual(NodeType.Ellipse);
  });

  test("Parse Nodes from specific pages", () => {
    CollectionParser.parseNodes(figmaFile.document, ["Elements"]);

    expect(NodesCollection.get("group-1")?.type).toEqual(NodeType.Group);
    expect(NodesCollection.get("graphic-3")).toEqual(undefined);
  });

  test.each([
    [NodeType.Connector, ConnectorNode],
    [NodeType.Embed, EmbedNode],
    [NodeType.LinkUnfurl, LinkUnfurlNode],
    [NodeType.ShapeWithText, ShapeWithTextNode],
    [NodeType.Slice, SliceNode],
    [NodeType.Sticky, StickyNode],
    [NodeType.Table, TableNode],
    [NodeType.TableCell, TableCellNode],
    [NodeType.TextPath, TextPathNode],
    [NodeType.TransformGroup, TransformGroupNode],
    [NodeType.Widget, WidgetNode],
  ])("Parses %s into its node class and retains its definition", (type, Node) => {
    const definition = { absoluteBoundingBox: { x: 5, y: 10, width: 20, height: 30 }, visible: false };
    CollectionParser.parseNodes({
      id: "parent",
      type: NodeType.Canvas,
      name: "Page",
      children: [{ id: "node", name: "Node", type, ...definition }],
    });

    const node = NodesCollection.get("node");
    expect(node).toBeInstanceOf(Node);
    expect(NodesCollection.getByType(type)).toEqual([node]);
    expect(node?.definition).toMatchObject(definition);
    expect(node?.parent?.id).toBe("parent");
    expect(NodesCollection.get("parent")?.children).toEqual([node]);
  });

  test("Preserves unknown node data and parses its descendants", () => {
    CollectionParser.parseNodes({
      id: "unknown",
      type: "FUTURE_NODE_TYPE",
      name: "Container",
      addedProperty: { revision: 3 },
      children: [{ id: "slice", type: NodeType.Slice, name: "Slice" }],
    });

    const node = NodesCollection.getByType(NodeType.Generic)[0];
    const slice = NodesCollection.getByType(NodeType.Slice)[0];
    expect(node).toBeInstanceOf(UnknownNode);
    expect(node.originalType).toBe("FUTURE_NODE_TYPE");
    expect(node.definition.addedProperty).toEqual({ revision: 3 });
    expect(node.children).toEqual([slice]);
    expect(slice.parent).toBe(node);
  });

  test("Preserves connector endpoints and the text of nested table cells", () => {
    CollectionParser.parseNodes({
      id: "canvas",
      type: NodeType.Canvas,
      children: [
        {
          id: "connector",
          type: NodeType.Connector,
          connectorStart: { endpointNodeId: "table", magnet: "RIGHT" },
          connectorEnd: { position: { x: 8, y: 13 } },
          connectorLineType: "ELBOWED",
        },
        {
          id: "table",
          type: NodeType.Table,
          children: [{ id: "cell", type: NodeType.TableCell, characters: "Cell text" }],
        },
      ],
    });

    const [connector] = NodesCollection.getByType(NodeType.Connector);
    const [table] = NodesCollection.getByType(NodeType.Table);
    const [cell] = NodesCollection.getByType(NodeType.TableCell);
    expect(connector.definition.connectorStart).toEqual({ endpointNodeId: "table", magnet: "RIGHT" });
    expect(connector.definition.connectorEnd).toEqual({ position: { x: 8, y: 13 } });
    expect(connector.definition.connectorLineType).toBe("ELBOWED");
    expect(cell.definition.characters).toBe("Cell text");
    expect(table.children).toEqual([cell]);
    expect(cell.parent).toBe(table);
  });

  test("Parse Components", () => {
    CollectionParser.parseNodes(figmaFile.document);
    CollectionParser.parseComponents("test", figmaFile.componentSets, figmaFile.components);

    expect(ComponentsCollection.get("component-set-1")?.variantNodes[0].id).toEqual("component-1");
    expect(ComponentsCollection.get("component-set-1")?.definition.name).toEqual("Component");
    expect(ComponentsCollection.get("component-3")?.variantNodes[0].id).toEqual("component-3");
    expect(ComponentsCollection.get("component-3")?.definition.name).toEqual("Single Component");
  });

  test("Parse Tokens", () => {
    CollectionParser.parseNodes(figmaFile.document);
    CollectionParser.parseTokens(tokensFile, figmaFile.styles);

    expect(TokensCollection.getStyle("style")?.data).toEqual({ color: new ColorValue({ r: 1, g: 0, b: 0 }) });
    expect(TokensCollection.getStyle("style")?.name).toEqual("Red");

    expect(TokensCollection.getCollection("22:33")?.name).toEqual("Themes");
    expect(TokensCollection.getByCollection("22:33")?.[0].name).toEqual("Var:Red");
    expect(TokensCollection.getByKey("VariableID:11:22")?.name).toEqual("Var:Red");
    expect(TokensCollection.getModeName("55:66")).toEqual("Dark Theme");
    const red = new ColorValue({ r: 1, g: 0, b: 0, a: 1 });
    expect(TokensCollection.resolveTokenVariable("11:22")).toEqual({ Dark: red });
    expect(TokensCollection.resolveTokenVariable("33:44")).toEqual({ Dark: red });
  });

  test("Parses style metadata without a variables response", () => {
    CollectionParser.parseNodes(figmaFile.document);
    CollectionParser.parseTokens(undefined, figmaFile.styles);

    expect(NodeStylesCollection.get("style")?.name).toBe("Red");
    expect(TokensCollection.getStyle("style")?.name).toBe("Red");
    expect(TokensCollection.size).toBe(0);
  });
});
