import { type GenericNodeData, NodeType } from "../types";
import { FigmaNode } from "./node";

export class UnknownNode extends FigmaNode<GenericNodeData<NodeType.Generic> & Record<string, unknown>> {
  readonly originalType: string | undefined;

  constructor(data: Record<string, unknown>, parentId?: string) {
    super({ ...data, type: NodeType.Generic }, parentId);
    this.originalType = typeof data.type === "string" ? data.type : undefined;
  }
}
