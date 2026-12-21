import type { Node as RestNode } from "@figma/rest-api-spec";
import {
  type Component,
  type FigmaComponentData,
  type FigmaComponentVariant,
  type NodesMap,
  type Style,
  type VariablesFile,
  NodeType,
  isNodeType,
  isTypedNode,
} from "../../types";
import { FigmaComponent } from "../parse/component";
import type { FigmaNode } from "../../nodes";
import type { Parser as NodeParser } from "../parse";
import {
  BooleanOperationNode,
  CanvasNode,
  ComponentNode,
  ComponentSetNode,
  ConnectorNode,
  DocumentNode,
  EllipseNode,
  EmbedNode,
  FrameNode,
  GroupNode,
  InstanceNode,
  LineNode,
  LinkUnfurlNode,
  RectangleNode,
  RegularPolygonNode,
  SectionNode,
  ShapeWithTextNode,
  SliceNode,
  StarNode,
  StickyNode,
  TableCellNode,
  TableNode,
  TextNode,
  TextPathNode,
  TransformGroupNode,
  UnknownNode,
  VectorNode,
  WashiTapeNode,
  WidgetNode,
} from "../../nodes";
import type { ExportPlugin } from "../parse";
import { ParsedNode } from "../parse/parsed-node";
import { TokensCollection } from "../tokens-collection";
import { NodesCollection } from "../nodes-collection";
import { matchesPageName } from "./page-scope";
import { ComponentsCollection } from "../components-collection";
import { NodeNameMap, NodeStylesCollection, NodeTokensCollections, ParsedNodesCollection } from "./maps";

const nodeConstructors = {
  [NodeType.BooleanOperation]: BooleanOperationNode,
  [NodeType.Canvas]: CanvasNode,
  [NodeType.Component]: ComponentNode,
  [NodeType.ComponentSet]: ComponentSetNode,
  [NodeType.Connector]: ConnectorNode,
  [NodeType.Document]: DocumentNode,
  [NodeType.Ellipse]: EllipseNode,
  [NodeType.Embed]: EmbedNode,
  [NodeType.Frame]: FrameNode,
  [NodeType.Generic]: UnknownNode,
  [NodeType.Group]: GroupNode,
  [NodeType.Instance]: InstanceNode,
  [NodeType.Line]: LineNode,
  [NodeType.LinkUnfurl]: LinkUnfurlNode,
  [NodeType.Rectangle]: RectangleNode,
  [NodeType.RegularPolygon]: RegularPolygonNode,
  [NodeType.Section]: SectionNode,
  [NodeType.ShapeWithText]: ShapeWithTextNode,
  [NodeType.Slice]: SliceNode,
  [NodeType.Star]: StarNode,
  [NodeType.Sticky]: StickyNode,
  [NodeType.Table]: TableNode,
  [NodeType.TableCell]: TableCellNode,
  [NodeType.Text]: TextNode,
  [NodeType.TextPath]: TextPathNode,
  [NodeType.TransformGroup]: TransformGroupNode,
  [NodeType.Vector]: VectorNode,
  [NodeType.WashiTape]: WashiTapeNode,
  [NodeType.Widget]: WidgetNode,
} satisfies {
  [Type in NodeType]: new (data: Record<string, unknown>, parentId?: string) => NodesMap[Type];
} & Record<RestNode["type"], new (data: Record<string, unknown>, parentId?: string) => FigmaNode>;

class Parser {
  parseComponents(fileName: string, sets: Record<string, Component> = {}, components: Record<string, Component> = {}) {
    const singleVariantComponents = Object.keys(components)
      .filter((id) => !components[id].componentSetId)
      .map((id): FigmaComponentData => {
        return {
          nodeId: id,
          name: components[id].name,
          description: components[id].description,
          variants: [],
          fileName,
        };
      });

    const multiVariantComponents = Object.keys(sets).map((setId): FigmaComponentData => {
      const variants = Object.keys(components)
        .filter((componentId) => components[componentId].componentSetId === setId)
        .map((componentId): FigmaComponentVariant => {
          return {
            nodeId: componentId,
            name: components[componentId].name,
            description: components[componentId].description,
          };
        });

      return {
        nodeId: setId,
        name: sets[setId].name,
        description: sets[setId].description,
        variants,
        fileName,
      };
    });

    [...singleVariantComponents, ...multiVariantComponents].forEach((data) => {
      const component = new FigmaComponent(data);

      // Store using the component id
      ComponentsCollection.set(data.nodeId, component);
    });
  }

  parseNodes(data?: Record<string, unknown>, pageFilters?: (string | RegExp)[], parentId?: string) {
    if (typeof data?.id !== "string" || !data.id || typeof data.type !== "string") return;

    const { id, name, type } = data;
    if (type === NodeType.Canvas && !matchesPageName(name, pageFilters)) {
      return;
    }

    const Node = isNodeType(type) ? nodeConstructors[type] : UnknownNode;
    const node: FigmaNode = new Node(data, parentId);
    NodesCollection.set(id, node);

    if (node.name) {
      const collection = NodeNameMap.get(node.name) || [];
      NodeNameMap.set(node.name, [...collection, id]);
    }

    for (const [styleId, style] of Object.entries(node.styles)) {
      TokensCollection.setStyle(styleId, style);
    }

    if (Array.isArray(data.children)) {
      data.children.forEach((nodeData) => this.parseNodes(nodeData, pageFilters, id));
    }
  }

  parseTokens(variables?: VariablesFile, styles: Record<string, Style> = {}) {
    if (variables?.meta) {
      Object.values(variables.meta.variables).forEach((variable) => {
        TokensCollection.set(variable.id, variable);
      });
      Object.values(variables.meta.variableCollections).forEach((collection) => {
        NodeTokensCollections.set(collection.id, collection);
      });
    }

    Object.entries(styles).forEach(([key, style]) => {
      NodeStylesCollection.set(key, { id: key, ...style });
    });
  }

  async generateParsedNodes(plugin: ExportPlugin, isCurrent: () => boolean = () => true) {
    for (const node of NodesCollection.values()) {
      if (!isCurrent()) return;
      const type = node.type as keyof NodesMap;
      const id = node.id;
      if (type && id && isTypedNode(node, type)) {
        if (node.isGraphicNode && plugin.graphicParser) {
          if (!node.parent?.isGraphicNode) {
            const parsedNode = await plugin.graphicParser.parse(node);
            if (!isCurrent()) return;

            ParsedNodesCollection.set(id, new ParsedNode(parsedNode, []));
          }
        } else {
          const parser = plugin.parsers[type] as NodeParser<keyof NodesMap>;
          if (parser) {
            const data = await parser.parse(node);
            if (!isCurrent()) return;
            const children = node.children.map((child) => child.id).filter((id): id is string => !!id) || [];
            const parsedNode = new ParsedNode(data, children);

            ParsedNodesCollection.set(id, parsedNode);
          }
        }
      }
    }
  }
}

export const CollectionParser = new Parser();
