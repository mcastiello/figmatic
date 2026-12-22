import { TextAlignHorizontal, TextAlignVertical, TextCase, TextDecoration, TextTruncation } from "@mcastiello/figmatic";
import { parseTextStyles } from "./style-parse";

test("maps authored typography and truncation to CSS declarations", () => {
  const styles = parseTextStyles({
    fontFamily: "Body Sans",
    fontSize: 20,
    lineHeightPercentFontSize: 120,
    paragraphIndent: 8,
    textCase: TextCase.SmallCaps,
    textDecoration: TextDecoration.Strikethrough,
    textAlignHorizontal: TextAlignHorizontal.Justified,
    textAlignVertical: TextAlignVertical.Bottom,
    opentypeFlags: { kern: 1, ligs: 0, swsh: 2, unsupported: 1 },
    textTruncation: TextTruncation.Ending,
    maxLines: 3,
  });

  expect(Object.fromEntries(styles)).toEqual({
    "font-family": '"Body Sans"',
    "font-size": "1.25rem",
    "line-height": "120%",
    "text-indent": "0.5rem",
    "text-align": "justify",
    "align-content": "end",
    "font-feature-settings": '"kern" 1, "ligs" 0',
    "font-variant": "small-caps",
    "text-decoration": "line-through",
    display: "-webkit-box",
    "-webkit-box-orient": "vertical",
    "-webkit-line-clamp": "3",
    overflow: "hidden",
  });
});

test("emits single-line ellipsis styles when no line limit is authored", () => {
  expect(Object.fromEntries(parseTextStyles({ textTruncation: TextTruncation.Enabled }))).toEqual({
    "text-overflow": "ellipsis",
    "white-space": "nowrap",
    overflow: "hidden",
  });
});
