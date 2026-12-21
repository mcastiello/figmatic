import type { VariableCollection } from "@mcastiello/figmatic";
import { collectTokenThemes } from "./token-themes";

function collection(id: string, modes: [id: string, name: string][], defaultModeId = modes[0][0]): VariableCollection {
  return {
    id,
    key: id,
    name: id,
    variableIds: [],
    modes: modes.map(([modeId, name]) => ({ modeId, name })),
    defaultModeId,
  };
}

test("groups matching configured labels across collections without inferring other theme relationships", () => {
  const colors = collection("colors", [
    ["dark-colors", "Dark"],
    ["dim-colors", "Dim Mode"],
    ["night-colors", "Night Dark"],
  ]);
  const spacing = collection("spacing", [
    ["dark-spacing", "DARK"],
    ["dim-spacing", " dim   mode "],
    ["dark-theme-spacing", "Dark Theme"],
  ]);
  const background = collection("background", [["dark-background", "Dark"]]);

  expect(collectTokenThemes([spacing, background, colors])).toEqual([
    {
      id: "dark",
      label: "dark",
      classes: ["theme-dark"],
      modes: new Map([
        ["colors", "dark-colors"],
        ["spacing", "dark-spacing"],
      ]),
    },
    {
      id: "dark-theme",
      label: "dark-theme",
      classes: ["theme-dark-theme"],
      modes: new Map([["spacing", "dark-theme-spacing"]]),
    },
    {
      id: "dim-mode",
      label: "dim-mode",
      classes: ["theme-dim-mode"],
      modes: new Map([
        ["colors", "dim-colors"],
        ["spacing", "dim-spacing"],
      ]),
    },
    {
      id: "night-dark",
      label: "night-dark",
      classes: ["theme-night-dark"],
      modes: new Map([["colors", "night-colors"]]),
    },
  ]);
});

test("includes every named alternative in a multi-mode collection", () => {
  const settings = collection("settings", [
    ["default", "Default"],
    ["mode-1", "Mode 1"],
    ["compact", "Compact"],
    ["numeric", "2x Density"],
  ]);
  const plain = collection("plain", [["only", "Regular Theme"]]);

  expect(collectTokenThemes([settings, plain])).toEqual([
    { id: "2x-density", label: "2x-density", classes: ["theme-2x-density"], modes: new Map([["settings", "numeric"]]) },
    { id: "compact", label: "compact", classes: ["theme-compact"], modes: new Map([["settings", "compact"]]) },
    { id: "default", label: "default", classes: ["theme-default"], modes: new Map([["settings", "default"]]) },
    { id: "mode-1", label: "mode-1", classes: ["theme-mode-1"], modes: new Map([["settings", "mode-1"]]) },
  ]);
  expect(collectTokenThemes([plain])).toEqual([]);
});

test("uses the authored component token modes as the only names", () => {
  const component = {
    ...collection("components", [
      ["light", "light theme"],
      ["dark", "dark theme"],
      ["institutional-light", "CMC-Institutional-2/light theme"],
      ["institutional-dark", "CMC-Institutional-2/dark theme"],
      ["oaop-light", "OAOP/light theme"],
      ["oaop-dark", "OAOP/dark theme"],
    ]),
    name: "Component tokens",
  };
  const density = {
    ...collection("density-id", [
      ["roomy", "Roomy"],
      ["compact", "Compact"],
    ]),
    name: "Density",
  };
  const palette = collection("palette", [
    ["core-light", "Light Theme"],
    ["core-dark", "Dark Theme"],
    ["core-night", "Night"],
  ]);

  const themes = collectTokenThemes([palette, component, density]);
  expect(themes.map(({ label }) => label)).toEqual([
    "light-theme",
    "dark-theme",
    "cmc-institutional-2-light-theme",
    "cmc-institutional-2-dark-theme",
    "oaop-light-theme",
    "oaop-dark-theme",
  ]);
  expect(themes[0].modes).toEqual(
    new Map([
      [component.id, "light"],
      [palette.id, "core-light"],
    ]),
  );
  expect(themes[1].modes).toEqual(
    new Map([
      [component.id, "dark"],
      [palette.id, "core-dark"],
    ]),
  );

  expect(collectTokenThemes([component, density], "DENSITY").map(({ label }) => label)).toEqual(["roomy", "compact"]);
  expect(collectTokenThemes([component, density], "density-id").map(({ label }) => label)).toEqual([
    "roomy",
    "compact",
  ]);
  expect(() => collectTokenThemes([component, density], "Unknown tokens")).toThrow("Unknown tokens");
});

test("keeps labels with the same slug distinct and chooses duplicate mode IDs deterministically", () => {
  const settings = collection(
    "settings",
    [
      ["accented-alt", "Cafe\u0301"],
      ["accented-default", "Caf\u00e9"],
      ["plain", "Cafe"],
    ],
    "accented-default",
  );
  const density = collection(
    "density",
    [
      ["contrast-b", "Contrast"],
      ["contrast-a", "CONTRAST"],
      ["root", "Default"],
    ],
    "root",
  );

  const themes = collectTokenThemes([settings, density]);
  expect(themes).toEqual([
    { id: "cafe", label: "cafe", classes: ["theme-cafe"], modes: new Map([["settings", "plain"]]) },
    {
      id: "cafe-2",
      label: "cafe-2",
      classes: ["theme-cafe-2"],
      modes: new Map([["settings", "accented-default"]]),
    },
    { id: "contrast", label: "contrast", classes: ["theme-contrast"], modes: new Map([["density", "contrast-a"]]) },
    { id: "default", label: "default", classes: ["theme-default"], modes: new Map([["density", "root"]]) },
  ]);
  expect(
    collectTokenThemes([
      { ...density, modes: [...density.modes].reverse() },
      { ...settings, modes: [...settings.modes].reverse() },
    ]),
  ).toEqual(themes);
});
