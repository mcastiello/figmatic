import { resolve } from "node:path";
import { emitComponentDeclarations } from "./declarations";

const panelSource = resolve(__dirname, "source.ts").replaceAll("\\", "/");
const badgeSource = resolve(__dirname, "css.ts").replaceAll("\\", "/");
const runtime = "@mcastiello/figmatic-html-plugin/component";

test.each([
  { extension: "mjs", declarations: "d.mts" },
  { extension: "js", declarations: "d.ts" },
])("emits declarations matching .$extension entry names and relative paths", ({ extension, declarations }) => {
  const sources = new Map([
    [
      panelSource,
      /* language=TypeScript */ `
        import { Badge } from "./css.js";
        export type BadgeType = typeof import("./css.js").Badge;
        export { Badge as ChildBadge } from "./css.js";
        export class Panel {
          badge = new Badge();
        }
      `,
    ],
    [
      badgeSource,
      /* language=TypeScript */ `
        export enum BadgeState {
          Enabled = "e0",
        }
        export class Badge {
          label = "";
        }
      `,
    ],
  ]);
  const outputNames = new Map([
    [panelSource, "components/pages/widgets/panel." + extension],
    [badgeSource, "components/shared/badge." + extension],
  ]);
  const emitted = emitComponentDeclarations(sources, outputNames, runtime);
  const panel = emitted.get("components/pages/widgets/panel." + declarations);
  const badge = emitted.get("components/shared/badge." + declarations);
  const badgeImport = "../../shared/badge." + extension;

  expect(emitted.size).toBe(2);
  expect(panel).toContain(`from "${badgeImport}"`);
  expect(panel).toContain(`typeof import("${badgeImport}").Badge`);
  expect(panel).toContain("badge: Badge;");
  expect(panel).not.toContain("./css.js");
  expect(badge).toContain('Enabled = "e0"');
  expect(badge).toContain("label: string;");
});

test("reports generated TypeScript diagnostics when declarations cannot be emitted", () => {
  const sources = new Map([[panelSource, "export const incompatible: string = 42;"]]);
  const outputNames = new Map([[panelSource, "components/panel.mjs"]]);

  expect(() => emitComponentDeclarations(sources, outputNames, runtime)).toThrow(
    /Could not emit Figmatic component declarations\.[\s\S]*TS2322/,
  );
});
