import { FigmaticSeverity, NodeType, type ExportedElement, type NodesMap, type ParsedComponent } from "../../types";
import { ComponentsCollection } from "../components-collection";
import { NodesCollection } from "../nodes-collection";
import { Logger } from "../utilities/log";
import { ParsedNodesCollection } from "../utilities/maps";
import { CollectionParser } from "../utilities/parser";
import { FigmaComponent } from "./component";
import { GraphicParser, Parser } from "./parser";
import type { ExportPlugin } from "./plugin";
import { Processor } from "./processor";

class TestComponentParser extends Parser<NodeType.Component> {
  async parse(node: NodesMap[NodeType.Component]): Promise<ParsedComponent> {
    this.log("Parsing a component", FigmaticSeverity.Debug, { id: node.id });
    return { styles: { name: node.id, rules: {} }, markup: { tag: "button" } };
  }
}

class TestGraphicParser extends GraphicParser {
  async parse(node: NodesMap[keyof NodesMap]): Promise<ParsedComponent> {
    return { styles: { name: node.id, rules: {} }, markup: { tag: "svg" } };
  }
}

class TestProcessor extends Processor {
  generateTokens = jest.fn(async () => ({ name: "tokens.css", content: ":root {}" }));
  generateStyles = jest.fn(async () => [{ name: "shared.css", content: ".button {}" }]);
  generateComponent = jest.fn(async (component: FigmaComponent, sharedStyles: ExportedElement[]) => {
    this.log("Generating a component");
    const parsed = this.getParsedNode(component.definition.nodeId);
    if (!parsed) throw new Error("Component was not parsed.");
    const tags = [parsed.definition.markup.tag, ...parsed.children.map((child) => child.definition.markup.tag)];
    return { name: `${parsed.name}.html`, content: [...sharedStyles.map(({ name }) => name), ...tags].join(" ") };
  });
}

describe("Export plugin pipeline", () => {
  afterEach(() => {
    ComponentsCollection.clear();
    ParsedNodesCollection.clear();
    NodesCollection.clear();
    jest.restoreAllMocks();
  });

  test("uses the registered parsers and supplies parsed nodes and shared styles to the processor", async () => {
    CollectionParser.parseNodes({
      id: "button",
      name: "Button",
      type: NodeType.Component,
      children: [
        {
          id: "icon",
          type: NodeType.BooleanOperation,
          children: [{ id: "icon-path", type: NodeType.Vector }],
        },
        { id: "unhandled", type: NodeType.Section },
      ],
    });
    const component = new FigmaComponent({
      nodeId: "button",
      name: "Button",
      description: "",
      variants: [],
      fileName: "document",
    });
    ComponentsCollection.set(component.definition.nodeId, component);
    const componentParser = new TestComponentParser();
    const graphicParser = new TestGraphicParser();
    const processor = new TestProcessor();
    const parseComponent = jest.spyOn(componentParser, "parse");
    const parseGraphic = jest.spyOn(graphicParser, "parse");
    const log = jest.spyOn(Logger, "log");
    const plugin: ExportPlugin = { parsers: { [NodeType.Component]: componentParser }, graphicParser, processor };
    ComponentsCollection.registerExportPlugin(plugin, "test-exporter");

    await CollectionParser.generateParsedNodes(plugin);
    const files = await ComponentsCollection.generateExport("test-exporter");

    expect(parseComponent).toHaveBeenCalledWith(NodesCollection.get("button"));
    expect(parseGraphic).toHaveBeenCalledTimes(1);
    expect(parseGraphic).toHaveBeenCalledWith(NodesCollection.get("icon"));
    expect(log).toHaveBeenCalledWith("Parsing a component", FigmaticSeverity.Debug, expect.any(Number), {
      id: "button",
    });
    expect(log).toHaveBeenCalledWith("Generating a component", FigmaticSeverity.Info, expect.any(Number), undefined);
    expect(ParsedNodesCollection.get("button")?.children).toEqual([ParsedNodesCollection.get("icon")]);
    expect(ParsedNodesCollection.has("icon-path")).toBe(false);
    expect(ParsedNodesCollection.has("unhandled")).toBe(false);
    expect(processor.generateComponent).toHaveBeenCalledWith(component, [
      { name: "shared.css", content: ".button {}" },
    ]);
    expect(files).toEqual({ "tokens.css": ":root {}", "button.html": "shared.css button svg" });
  });

  test("continues exporting other components after a processor failure", async () => {
    const missing = new FigmaComponent({
      nodeId: "missing",
      name: "Missing",
      description: "",
      variants: [],
      fileName: "document",
    });
    const available = new FigmaComponent({
      nodeId: "available",
      name: "Available",
      description: "",
      variants: [],
      fileName: "document",
    });
    ComponentsCollection.set("missing", missing);
    ComponentsCollection.set("available", available);
    CollectionParser.parseNodes({ id: "available", type: NodeType.Component });
    const processor = new TestProcessor();
    const tokenFailure = new Error("Could not generate tokens.");
    processor.generateTokens.mockRejectedValueOnce(tokenFailure);
    const log = jest.spyOn(Logger, "log");
    const plugin: ExportPlugin = { parsers: { [NodeType.Component]: new TestComponentParser() }, processor };
    ComponentsCollection.registerExportPlugin(plugin, "partial-exporter");

    await CollectionParser.generateParsedNodes(plugin);
    const files = await ComponentsCollection.generateExport("partial-exporter");

    expect(processor.generateComponent).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith("Error while generating tokens", FigmaticSeverity.Error, expect.any(Number), {
      error: tokenFailure,
    });
    expect(log).toHaveBeenCalledWith(
      'Error while exporting component "Missing"',
      FigmaticSeverity.Error,
      expect.any(Number),
      { error: expect.any(Error) },
    );
    expect(files).toEqual({ "available.html": "shared.css button" });
  });
});
