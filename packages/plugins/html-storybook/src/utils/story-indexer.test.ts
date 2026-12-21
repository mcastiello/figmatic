import { groupFigmaticVisuals } from "./story-indexer";

test("groups generated visual stories by sidebar title and preserves their CSF identity", async () => {
  const title = "Exportable components/Search Field";
  const playground = { type: "story", title, name: "Playground", exportName: "Playground" };
  const visual = {
    type: "story",
    title,
    name: "Visuals/State=Focus",
    exportName: "VisualStateFocus",
    metaId: "figmatic-search-field",
    importPath: "/src/generated/exportable-components/search-field.stories.js",
    __id: "figmatic-search-field--visual-state-focus",
    tags: ["figmatic-visual"],
  };
  const unrelated = { type: "story", title, name: "Visuals/Manually named", exportName: "Manual" };
  const docs = { type: "docs", title, name: "Visuals/Docs", exportName: "Docs", tags: ["figmatic-visual"] };
  const storyIndexer = {
    test: /\.stories\.js$/,
    createIndex: jest.fn(async () => [playground, visual, unrelated, docs]),
  };
  const [indexer] = await groupFigmaticVisuals([storyIndexer]);
  const options = { makeTitle: () => title };

  expect(indexer.test).toBe(storyIndexer.test);
  const entries = await indexer.createIndex(visual.importPath, options);
  expect(storyIndexer.createIndex).toHaveBeenCalledWith(visual.importPath, options);
  expect(entries[0]).toBe(playground);
  expect(entries[1]).toEqual({ ...visual, title: `${title}/Visuals`, name: "State=Focus" });
  expect(entries[2]).toBe(unrelated);
  expect(entries[3]).toBe(docs);
  expect(visual.name).toBe("Visuals/State=Focus");
});
