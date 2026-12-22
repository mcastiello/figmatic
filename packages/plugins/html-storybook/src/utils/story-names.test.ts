import { capitalizeWord, formatStoryTitle, storyNameWords, uniqueName } from "./story-names";

test("normalizes combining marks and splits a story label into identifier words", () => {
  expect(storyNameWords("caf\u00e9 / a\u0301ction #42")).toEqual(["cafe", "action", "42"]);
  expect(storyNameWords(" / ")).toEqual([]);
  expect(storyNameWords("caf\u00e9 / action #42").map(capitalizeWord).join("")).toBe("CafeAction42");
  expect(capitalizeWord("")).toBe("");
});

test.each([
  ["Icon/additional-info", "Icon/Additional Info"],
  ["Icon/AnalystRatings", "Icon/Analyst Ratings"],
  ["Icon/alertCircleLine", "Icon/Alert Circle Line"],
  [" API / XAUUSDChart ", "API/XAUUSD Chart"],
  ["Icon/AssetClass/CFDs", "Icon/Asset Class/CFDs"],
  ["tradeHistory/past_orders (v1)", "Trade History/Past Orders (v1)"],
  ["caf\u00e9 & trader\u2019s FAQ", "Caf\u00e9 & Trader\u2019s FAQ"],
])("formats the component path %s as %s", (title, formatted) => {
  expect(formatStoryTitle(title)).toBe(formatted);
});

test("reserves each generated name and skips existing suffixes", () => {
  const names = new Set(["Visual", "Visual2"]);
  expect(uniqueName("Visual", names)).toBe("Visual3");
  expect(uniqueName("Visual", names)).toBe("Visual4");
  expect(uniqueName("Playground", names)).toBe("Playground");
  expect(names).toEqual(new Set(["Visual", "Visual2", "Visual3", "Visual4", "Playground"]));
});
