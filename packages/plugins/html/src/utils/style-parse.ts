import {
  FontsCollection,
  FontStyle,
  FontWeight,
  LineHeightUnit,
  TextAlignHorizontal,
  TextAlignVertical,
  TextCase,
  TextDecoration,
  TextTruncation,
  type NodeVariableBindings,
  type TypeStyle,
} from "@mcastiello/figmatic";
import { fontStyleTokenReference, tokenReference } from "./token-names";
import { lengthValue, rem } from "./styles";

type TextVariable = keyof NonNullable<TypeStyle["boundVariables"]>;
type TextBindings = Pick<NodeVariableBindings, TextVariable>;

export const parseTextStyles = (style: Partial<TypeStyle>, bindings?: TextBindings): Map<string, string> => {
  const map: Map<string, string> = new Map();
  const getBinding = (field: TextVariable) => {
    const styleAlias = style.boundVariables?.[field];
    if (styleAlias) return styleAlias;

    const aliases = bindings?.[field];
    const first = aliases?.[0];
    return first && aliases?.every(({ id }) => id === first.id) ? first : undefined;
  };
  const getToken = (field: TextVariable, fallback?: string) => tokenReference(getBinding(field)?.id, fallback);
  const setLength = (property: string, field: TextVariable, value: number | undefined): void => {
    if (value !== undefined) {
      map.set(property, lengthValue(value, getBinding(field)));
    } else {
      const token = getToken(field);
      if (token) map.set(property, `calc(${token} * ${rem(1)})`);
    }
  };

  let fontFamily: string | undefined;
  if (style.fontFamily) {
    const family = JSON.stringify(style.fontFamily).replaceAll("<", "\\3c ");
    fontFamily = FontsCollection.get(style.fontFamily) ?? family;
  }
  const fontFamilyValue = getToken("fontFamily", fontFamily) ?? fontFamily;
  if (fontFamilyValue) map.set("font-family", fontFamilyValue);

  const fontStyle = style.fontStyle?.toLowerCase() ?? "";
  const italic = style.semanticItalic ? style.semanticItalic === FontStyle.Italic : style.italic;
  let resolvedFontStyle: string | undefined;
  if (italic === false) {
    resolvedFontStyle = "normal";
  } else if (italic || fontStyle.includes("italic")) {
    resolvedFontStyle = "italic";
  } else if (fontStyle.includes("oblique")) {
    resolvedFontStyle = "oblique";
  }
  const fontStyleValue =
    fontStyleTokenReference(getBinding("fontStyle")?.id, resolvedFontStyle ?? "normal") ?? resolvedFontStyle;
  if (fontStyleValue) map.set("font-style", fontStyleValue);

  const bold = style.semanticWeight === FontWeight.Bold || /\bbold\b/.test(fontStyle);
  const fontWeight = style.fontWeight?.toString() ?? (bold ? "bold" : undefined);
  const fontWeightValue = getToken("fontWeight", fontWeight === "bold" ? "700" : fontWeight) ?? fontWeight;
  if (fontWeightValue) map.set("font-weight", fontWeightValue);

  setLength("font-size", "fontSize", style.fontSize);

  const lineHeightPercent = style.lineHeightPercentFontSize;
  const usePercent =
    style.lineHeightUnit === LineHeightUnit.FontSize ||
    (style.lineHeightPx === undefined && lineHeightPercent !== undefined);
  const lineHeightToken = getToken("lineHeight", (usePercent ? lineHeightPercent : style.lineHeightPx)?.toString());
  if (lineHeightToken) {
    map.set("line-height", `calc(${lineHeightToken} * ${usePercent ? "1%" : rem(1)})`);
  } else if (style.lineHeightPx !== undefined) {
    map.set("line-height", rem(style.lineHeightPx));
  } else if (lineHeightPercent !== undefined) {
    map.set("line-height", `${lineHeightPercent}%`);
  }

  setLength("letter-spacing", "letterSpacing", style.letterSpacing);
  setLength("text-indent", "paragraphIndent", style.paragraphIndent);

  if (style.textAlignHorizontal) {
    const align = style.textAlignHorizontal;
    map.set("text-align", align === TextAlignHorizontal.Justified ? "justify" : align.toLowerCase());
  }

  if (style.textAlignVertical && style.textAlignVertical !== TextAlignVertical.Top) {
    map.set("align-content", style.textAlignVertical === TextAlignVertical.Center ? "center" : "end");
  }

  if (style.fontVariantPosition && style.fontVariantPosition !== "NORMAL") {
    map.set("font-variant-position", style.fontVariantPosition.toLowerCase());
  }

  const fontFeatures = Object.entries(style.opentypeFlags ?? {})
    .filter(([tag, value]) => /^[a-z0-9]{4}$/i.test(tag) && (value === 0 || value === 1))
    .map(([tag, value]) => `"${tag}" ${value}`);
  if (fontFeatures.length > 0) {
    map.set("font-feature-settings", fontFeatures.join(", "));
  }

  switch (style.textCase) {
    case TextCase.Lower:
      map.set("text-transform", "lowercase");
      break;
    case TextCase.Upper:
      map.set("text-transform", "uppercase");
      break;
    case TextCase.Title:
      map.set("text-transform", "capitalize");
      break;
    case TextCase.SmallCaps:
    case TextCase.SmallCapsForced:
      map.set("font-variant", "small-caps");
  }

  switch (style.textDecoration) {
    case TextDecoration.Strikethrough:
      map.set("text-decoration", "line-through");
      break;
    case TextDecoration.Underline:
      map.set("text-decoration", "underline");
      break;
  }

  if (style.textTruncation === TextTruncation.Enabled || style.textTruncation === TextTruncation.Ending) {
    if (style.maxLines && style.maxLines > 1) {
      map.set("display", "-webkit-box");
      map.set("-webkit-box-orient", "vertical");
      map.set("-webkit-line-clamp", String(style.maxLines));
    } else {
      map.set("text-overflow", "ellipsis");
      map.set("white-space", "nowrap");
    }
    map.set("overflow", "hidden");
  }

  return map;
};
