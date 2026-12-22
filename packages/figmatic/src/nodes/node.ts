import {
  type Effect,
  type GenericNode,
  type GenericNodeData,
  type NodeDefinitionData,
  type NodesMap,
  type Paint,
  type TokenStyleTypes,
  type TypeStyle,
  isNodeData,
  isStyledNode,
  isExportableNode,
  NodeType,
} from "../types";
import { GRAPHIC_NODES, STYLE_PROPERTY_MAP } from "../types/internal";
import { TokensCollection } from "../resources/tokens-collection";
import { NodesCollection } from "../resources/nodes-collection";
import { parseColors, type WithColorValues } from "../resources/parse/color";

type ParsedDefinition<DataType extends GenericNodeData> = {
  [Key in keyof NodeDefinitionData<DataType>]: WithColorValues<NodeDefinitionData<DataType>[Key]>;
};

export class FigmaNode<DataType extends GenericNodeData = GenericNodeData> {
  protected readonly nodeId: string = "";
  protected readonly nodeType: DataType["type"] = NodeType.Generic;
  protected readonly data: ParsedDefinition<DataType>;
  protected readonly childrenIds: string[] | undefined;
  protected readonly parentId: string | undefined;

  get DefaultValues(): NodeDefinitionData<DataType> {
    return {
      componentPropertyReferences: {},
      explicitVariableModes: {},
      rotation: 0,
      visible: true,
    } as NodeDefinitionData<DataType>;
  }

  constructor(data: Record<string, unknown>, parentId?: string) {
    let definition = this.DefaultValues;
    if (isNodeData<GenericNode<DataType["type"]>>(data)) {
      const { id, type, children, ...fields } = data;
      this.nodeId = id;
      this.nodeType = type;
      this.parentId = parentId;
      this.childrenIds = children?.map(({ id }) => id);
      definition = { ...definition, ...fields };
    }
    this.data = parseColors(definition) as ParsedDefinition<DataType>;
  }

  get id() {
    return this.nodeId;
  }

  get type() {
    return this.nodeType;
  }

  get name() {
    return this.data.name;
  }

  get definition() {
    return this.data;
  }

  get valid() {
    return !!this.nodeId;
  }

  get children() {
    return (
      this.childrenIds
        ?.map((id) => NodesCollection.get(id))
        .filter((node): node is FigmaNode => !!node && node.valid) || []
    );
  }

  get parent(): FigmaNode | undefined {
    return this.parentId ? NodesCollection.get(this.parentId) : undefined;
  }

  get isGraphicNode() {
    return (
      GRAPHIC_NODES.includes(this.nodeType as NodeType) ||
      (isExportableNode(this.data) && this.data.exportSettings?.length > 0)
    );
  }

  getTokens(type: TokenStyleTypes) {
    if (this.data?.boundVariables) {
      const token = this.data.boundVariables[type];
      const list = Array.isArray(token) ? token : token ? [token] : [];

      return list.map(({ id }) => TokensCollection.get(id)).filter((token) => !!token);
    }
    return [];
  }

  isDescendant(id?: string): boolean {
    return !!id && !!this.parent && (this.parent.id === id || this.parent.isDescendant(id));
  }

  getNodesByType<Type extends keyof NodesMap>(type: Type): NodesMap[Type][] {
    return NodesCollection.getByType(type).filter((node) => node.isDescendant(this.id));
  }

  get styles(): Record<string, WithColorValues<Paint | Effect | TypeStyle>> {
    const values = { ...this.data };
    const styles: [string, WithColorValues<Paint | Effect | TypeStyle>][] = [];
    if (isStyledNode(values)) {
      const types: TokenStyleTypes[] = Object.keys(values.styles) as TokenStyleTypes[];

      for (const key of types) {
        const id = values.styles?.[key];
        const value = values[STYLE_PROPERTY_MAP[key]];
        const first = Array.isArray(value) ? value[0] : value;
        if (id && first) styles.push([id, parseColors(first)]);
      }
    }
    return Object.fromEntries(styles);
  }
}
