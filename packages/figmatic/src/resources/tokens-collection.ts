import {
  type Effect,
  type SavedStyleSample,
  type Paint,
  type StyleData,
  type TypeStyle,
  type Variable,
  type VariableAlias,
  type VariableValue,
  type VariableCollection,
  type VariableMode,
  isVariableAlias,
} from "../types";
import { ColorValue, parseColors, type WithColorValues } from "./parse/color";
import { NodeStyles, NodeStylesCollection, NodeTokensCollections } from "./utilities/maps";
import type { SavedStyleSamples } from "./utilities/saved-style-samples";

let savedStyleSamples: SavedStyleSamples = new Map();

export function setSavedStyleSamples(samples: SavedStyleSamples): void {
  savedStyleSamples = samples;
}

type ParsedVariable = WithColorValues<Variable>;
type ResolvedVariableValue = boolean | number | string | ColorValue | undefined;

class TokensCollectionMap extends Map<string, ParsedVariable> {
  #revision = 0;

  get revision(): number {
    return this.#revision;
  }

  override set(id: string, variable: Variable): this {
    super.set(id, parseColors(variable));
    this.#revision++;
    return this;
  }

  override delete(id: string): boolean {
    const deleted = super.delete(id);
    if (deleted) this.#revision++;
    return deleted;
  }

  getByCollection(collectionId: string): ParsedVariable[] {
    const collection = NodeTokensCollections.get(collectionId);

    return collection?.variableIds?.map((id) => this.get(id)).filter((value): value is ParsedVariable => !!value) || [];
  }

  getCollection(collectionId: string): VariableCollection | undefined {
    return NodeTokensCollections.get(collectionId);
  }

  getCollections(): VariableCollection[] {
    return Array.from(NodeTokensCollections.values());
  }

  setStyle(id: string, style: TypeStyle | Paint | Effect) {
    NodeStyles.set(id, style);
  }

  getStyle(id: string): StyleData | undefined {
    const style = NodeStylesCollection.get(id);
    const data = NodeStyles.get(id);

    if (style && data) {
      return {
        ...style,
        data,
      };
    }
  }

  /** Gets representative values for a saved style, independent of the selected pages. */
  getStyleSamples(id: string): readonly SavedStyleSample[] {
    return savedStyleSamples.get(id) ?? [];
  }

  getStyles(): StyleData[] {
    return Array.from(NodeStylesCollection.keys())
      .map((id) => this.getStyle(id))
      .filter((data): data is StyleData => !!data);
  }

  getByKey(key: string): ParsedVariable | undefined {
    key = key.split("/").shift()?.replace("VariableID:", "") || "";
    if (key) {
      return Array.from(this.values()).find((token) => token.key === key);
    }
  }

  getModeName(id: string): string | undefined {
    return this.getCollections()
      .reduce((modes: VariableMode[], collection) => [...modes, ...collection.modes], [])
      .find((mode) => mode.modeId === id)?.name;
  }

  resolveTokenVariable(id: string): Record<string, ResolvedVariableValue> {
    return this.resolveVariableModes(id, new Set());
  }

  private resolveVariableModes(id: string, ancestors: Set<string>): Record<string, ResolvedVariableValue> {
    const token = this.get(id) || this.getByKey(id);
    if (!token || ancestors.has(token.id)) {
      return {};
    }

    const lineage = new Set(ancestors).add(token.id);
    return Object.fromEntries(
      Object.entries(token.valuesByMode).flatMap<[string, ResolvedVariableValue]>(([mode, value]) => {
        if (isVariableAlias(value)) {
          return Object.entries(this.resolveVariableModes(value.id, lineage)).map(
            ([aliasMode, resolved]): [string, ResolvedVariableValue] => [
              aliasMode === mode ? mode : `${mode}+${aliasMode}`,
              resolved,
            ],
          );
        }
        return [[mode, this.resolveComposedColor(value, mode, lineage)]];
      }),
    );
  }

  private resolveComposedColor(
    value: WithColorValues<Exclude<VariableValue, VariableAlias>>,
    mode: string,
    ancestors: Set<string>,
  ): ResolvedVariableValue {
    if (value && typeof value === "object" && !(value instanceof ColorValue)) {
      const color = this.resolveColorChannel(value.color, mode, ancestors);
      const opacity = this.resolveColorChannel(value.opacity, mode, ancestors);
      if (color instanceof ColorValue && typeof opacity === "number") {
        return color.withAlpha(opacity / 100);
      }
      return undefined;
    }
    return value ?? undefined;
  }

  private resolveColorChannel(
    value: ColorValue | number | VariableAlias,
    mode: string,
    ancestors: Set<string>,
  ): ResolvedVariableValue {
    if (!isVariableAlias(value)) {
      return value;
    }

    const token = this.get(value.id) || this.getByKey(value.id);
    if (!token || ancestors.has(token.id)) {
      return undefined;
    }

    const aliasMode = Object.hasOwn(token.valuesByMode, mode)
      ? mode
      : this.getCollection(token.variableCollectionId)?.defaultModeId;
    if (!aliasMode) {
      return undefined;
    }

    const aliasValue = token.valuesByMode[aliasMode];
    const lineage = new Set(ancestors).add(token.id);
    return isVariableAlias(aliasValue)
      ? this.resolveColorChannel(aliasValue, aliasMode, lineage)
      : this.resolveComposedColor(aliasValue, aliasMode, lineage);
  }

  override clear(): void {
    super.clear();
    this.#revision++;
    NodeTokensCollections.clear();
    NodeStylesCollection.clear();
    NodeStyles.clear();
    savedStyleSamples = new Map();
  }
}

export const TokensCollection = new TokensCollectionMap();
