import "../src/generated/tokens.css";

const [tokenThemes = []] = Object.values(
  import.meta.glob("../src/generated/themes.json", { eager: true, import: "default" }),
);
const [styleThemes = []] = Object.values(
  import.meta.glob("../src/generated/style-themes.json", { eager: true, import: "default" }),
);
const asDesigned = "__figmatic_as_designed__";

function createThemePicker(themes, attribute, title, icon) {
  const themesById = new Map(themes.map((theme) => [theme.id, theme]));
  let addedClasses = [];
  let previousTheme = null;
  let appliedTheme = null;

  return {
    toolbar: {
      title,
      icon,
      dynamicTitle: false,
      items: [
        { value: asDesigned, title: "As designed" },
        ...themes.map(({ id, label }) => ({ value: id, title: label })),
      ],
    },
    apply(id) {
      const root = document.documentElement;
      const theme = themesById.get(id);
      const currentTheme = root.getAttribute(attribute);
      if (currentTheme !== appliedTheme) previousTheme = currentTheme;

      root.classList.remove(...addedClasses);
      addedClasses = theme?.classes.filter((name) => !root.classList.contains(name)) ?? [];
      root.classList.add(...addedClasses);

      if (theme) {
        root.setAttribute(attribute, theme.id);
      } else if (appliedTheme !== null && currentTheme === appliedTheme) {
        if (previousTheme === null) root.removeAttribute(attribute);
        else root.setAttribute(attribute, previousTheme);
      }
      appliedTheme = theme?.id ?? null;
    },
  };
}

const tokenPicker = createThemePicker(tokenThemes, "data-figma-theme", "Token theme", "circlehollow");
const stylePicker = createThemePicker(styleThemes, "data-figma-style-theme", "Style theme", "contrast");

export default {
  parameters: { layout: "centered" },
  globalTypes: {
    tokenTheme: { toolbar: tokenPicker.toolbar },
    styleTheme: { toolbar: stylePicker.toolbar },
  },
  initialGlobals: { tokenTheme: asDesigned, styleTheme: asDesigned },
  decorators: [
    (story, { globals }) => {
      tokenPicker.apply(globals.tokenTheme);
      stylePicker.apply(globals.styleTheme);
      return story();
    },
  ],
};
