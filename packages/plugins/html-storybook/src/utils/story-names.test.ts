import { capitalizeWord, storyNameWords, uniqueName } from "./story-names";

test("normalizes combining marks and splits a story label into identifier words", () => {
  expect(storyNameWords("caf\u00e9 / a\u0301ction #42")).toEqual(["cafe", "action", "42"]);
  expect(storyNameWords(" / ")).toEqual([]);
  expect(storyNameWords("caf\u00e9 / action #42").map(capitalizeWord).join("")).toBe("CafeAction42");
  expect(capitalizeWord("")).toBe("");
});

test("reserves each generated name and skips existing suffixes", () => {
  const names = new Set(["Visual", "Visual2"]);
  expect(uniqueName("Visual", names)).toBe("Visual3");
  expect(uniqueName("Visual", names)).toBe("Visual4");
  expect(uniqueName("Playground", names)).toBe("Playground");
  expect(names).toEqual(new Set(["Visual", "Visual2", "Visual3", "Visual4", "Playground"]));
});
