import { ColorValue, parseColors } from "./color";

describe("Color", () => {
  test("Parse RGB Color value", () => {
    const color = new ColorValue({ r: 1, g: 0, b: 0 });

    expect(color.toString()).toEqual("#ff0000");
    expect(color.rgb).toEqual("rgb(255, 0, 0)");
    expect(color.toString(true)).toEqual("hsl(0, 100%, 50%)");
  });
  test("Parse RGBA Color value", () => {
    const color = new ColorValue({ r: 1, g: 0, b: 0, a: 0.5 });

    expect(color.toString()).toEqual("rgba(255, 0, 0, 0.5)");
    expect(color.toString(true)).toEqual("hsla(0, 100%, 50%, 0.5)");
  });

  test("keeps normalized channels and calculates hue and lightness independently from saturation", () => {
    const color = new ColorValue({ r: 0, g: 0.5, b: 0.5, a: 0 });

    expect(color.hue).toBe(0.5);
    expect(color.saturation).toBe(1);
    expect(color.lightness).toBe(0.25);
    expect(color.a).toBe(0);
    expect(color.toString(true)).toBe("hsla(180, 100%, 25%, 0)");
  });

  test("parses nested colors and round-trips the original RGB and RGBA data", () => {
    const input = {
      stops: [{ color: { r: 0.1, g: 0.2, b: 0.3 } }, { color: { a: 0, r: 0.1, g: 0.2, b: 0.3 } }],
      untouched: { position: 0, color: null },
    };

    const parsed = parseColors(input);

    expect(parsed.stops[0].color).toBeInstanceOf(ColorValue);
    expect(parsed.stops[0].color.a).toBe(1);
    expect(parsed.stops[1].color.a).toBe(0);
    expect(parsed.untouched).toBe(input.untouched);
    expect(parseColors(parsed)).toBe(parsed);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(input));
  });
});
