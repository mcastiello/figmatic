import type { Playground, StoryVariant } from "../types";
import { PlaygroundParser } from "./playground-parser";

test("keeps authored selections distinct and initializes a child edit from the active root snapshot", () => {
  const childLabel = {
    id: "caption",
    attribute: "data-caption",
    label: "Caption",
    value: "Child",
    target: "text" as const,
  };
  const slot = { slot: "detail-slot", name: "Detail", occurrence: 1, component: "detail" };
  const playground: Playground = {
    root: "root",
    components: {
      root: {
        defaults: { Layout: ["Wide"] },
        choices: { Layout: ["Wide"] },
        variants: [
          {
            selections: { Layout: ["Wide"] },
            texts: [],
            instances: [{ ...slot, selections: { Tone: ["Quiet", "Visual"] } }],
          },
        ],
      },
      detail: {
        defaults: { Tone: ["Quiet, Visual"] },
        choices: { Tone: ["Quiet, Visual", "Quiet", "Visual"] },
        variants: [
          { selections: { Tone: ["Quiet, Visual"] }, texts: [childLabel], instances: [] },
          { selections: { Tone: ["Quiet", "Visual"] }, texts: [childLabel], instances: [] },
        ],
      },
    },
  };
  const variants: StoryVariant[] = [
    {
      name: "Wide",
      selections: { Layout: ["Wide"] },
      texts: [{ ...childLabel, instances: [slot.slot], value: "Placed caption" }],
    },
  ];

  const controls = new PlaygroundParser(playground).parse(variants);

  expect(controls.args).toEqual({ detailTone: "Quiet, Visual (2)", detailCaption: "Placed caption" });
  expect(controls.argTypes).not.toHaveProperty("layout");
  expect(controls.groups["[]"].variants).toEqual({});
  expect(controls.argTypes.detailTone).toEqual({
    name: "Tone",
    type: { name: "string" },
    control: { type: "select" },
    options: ["Quiet, Visual", "Quiet, Visual (2)"],
    table: { category: "Instance / Detail" },
  });
  expect(controls.groups[JSON.stringify([["Detail", 1]])]).toEqual({
    variants: {
      Tone: {
        arg: "detailTone",
        options: { "Quiet, Visual": ["Quiet, Visual"], "Quiet, Visual (2)": ["Quiet", "Visual"] },
      },
    },
    texts: { "data-caption": "detailCaption" },
  });
});
