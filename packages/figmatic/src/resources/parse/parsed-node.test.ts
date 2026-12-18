import { ParsedNodesCollection } from "../utilities/maps";
import { ParsedNode } from "./parsed-node";

describe("ParsedNode", () => {
  afterEach(() => ParsedNodesCollection.clear());

  test("retains its definition and resolves children in order after they are parsed", () => {
    const data = {
      styles: { name: "Container", rules: { display: "flex" } },
      markup: { tag: "main", attributes: { class: "container" } },
    };
    const parsed = new ParsedNode(data, ["first", "missing", "second"]);
    const first = new ParsedNode({ styles: { name: "First", rules: {} }, markup: { tag: "span" } }, []);
    const second = new ParsedNode({ styles: { name: "Second", rules: {} }, markup: { tag: "span" } }, []);

    expect(parsed.name).toBe("Container");
    expect(parsed.definition).toBe(data);
    expect(parsed.children).toEqual([]);

    ParsedNodesCollection.set("second", second);
    ParsedNodesCollection.set("first", first);

    expect(parsed.children).toEqual([first, second]);
  });
});
