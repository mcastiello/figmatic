import { getFigmaPluginGlobals } from "./plugin";

describe("getFigmaPluginGlobals", () => {
  const globalNames = ["figma", "__html__", "__uiFiles__", "fetch"];
  const descriptors = new Map(globalNames.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));

  afterEach(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        Reflect.deleteProperty(globalThis, name);
      }
    }
  });

  test("requires Figma only when called", () => {
    expect(() => getFigmaPluginGlobals()).toThrow(ReferenceError);
  });

  test("preserves the host and forwards sandbox fetch", async () => {
    const figma = { mixed: Symbol("mixed"), variables: {} };
    const fetch = jest.fn().mockResolvedValue({ ok: true });
    const uiFiles = { main: "<main />" };
    Object.defineProperties(globalThis, {
      figma: { value: figma, configurable: true },
      __html__: { value: "<div />", configurable: true },
      __uiFiles__: { value: uiFiles, configurable: true },
      fetch: { value: fetch, configurable: true },
    });

    const globals = getFigmaPluginGlobals();
    expect(globals.figma).toBe(figma);
    expect(globals.figma.mixed).toBe(figma.mixed);
    expect(globals.__html__).toBe("<div />");
    expect(globals.__uiFiles__).toBe(uiFiles);
    await expect(globals.fetch("https://example.com", { method: "POST" })).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith("https://example.com", { method: "POST" });
  });

  test("handles a manifest without UI content", () => {
    Object.defineProperty(globalThis, "figma", { value: {}, configurable: true });

    const globals = getFigmaPluginGlobals();
    expect(globals.__html__).toBeUndefined();
    expect(globals.__uiFiles__).toBeUndefined();
  });
});
