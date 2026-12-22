import type { Color, RGBColor } from "../../types";

type ColorChannels = RGBColor & { a?: number };
type ParsedProperties<T> = { [Key in keyof T]: WithColorValues<T[Key]> };

export type WithColorValues<T> = T extends ColorValue
  ? T
  : T extends ColorChannels
    ? Exclude<keyof T, keyof ColorChannels> extends never
      ? ColorValue
      : ParsedProperties<T>
    : T extends object
      ? ParsedProperties<T>
      : T;

export function parseColors<T>(value: T): WithColorValues<T>;
export function parseColors(value: unknown): unknown {
  if (!value || typeof value !== "object" || value instanceof ColorValue) {
    return value;
  }

  if (Array.isArray(value)) {
    const parsed: unknown[] = value.map(parseColors);
    return parsed.some((item, index) => item !== value[index]) ? parsed : value;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return value;
  }

  const record = value as Record<string, unknown>;
  const { r, g, b, a } = record;
  const entries = Object.entries(record);
  if (
    typeof r === "number" &&
    typeof g === "number" &&
    typeof b === "number" &&
    (a === undefined || typeof a === "number") &&
    entries.every(([key]) => key === "r" || key === "g" || key === "b" || key === "a")
  ) {
    return new ColorValue(record as RGBColor | Color);
  }

  const parsed = entries.map(([key, item]) => [key, parseColors(item)] as const);
  return parsed.some(([key, item]) => item !== record[key]) ? Object.fromEntries(parsed) : value;
}

export class ColorValue {
  private readonly color: RGBColor | Color;
  private readonly h: number;
  private readonly s: number;
  private readonly l: number;

  constructor(color: RGBColor | Color) {
    this.color = { ...color };

    const max: number = Math.max(this.color.r, this.color.g, this.color.b);
    const min: number = Math.min(this.color.r, this.color.g, this.color.b);
    let h: number = 0;
    let s: number = 0;
    const l: number = (max + min) / 2;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

      switch (max) {
        case this.color.r:
          h = (this.color.g - this.color.b) / d + (this.color.g < this.color.b ? 6 : 0);
          break;
        case this.color.g:
          h = (this.color.b - this.color.r) / d + 2;
          break;
        case this.color.b:
          h = (this.color.r - this.color.g) / d + 4;
          break;
      }

      h /= 6;
    }

    this.h = h;
    this.s = s;
    this.l = l;
  }

  get r() {
    return this.color.r;
  }

  get g() {
    return this.color.g;
  }

  get b() {
    return this.color.b;
  }

  get a() {
    return "a" in this.color ? (this.color.a ?? 1) : 1;
  }

  get red() {
    return Math.round(this.color.r * 255);
  }

  get green() {
    return Math.round(this.color.g * 255);
  }

  get blue() {
    return Math.round(this.color.b * 255);
  }

  get alpha() {
    return this.a;
  }

  get hue() {
    return this.h;
  }

  get saturation() {
    return this.s;
  }

  get lightness() {
    return this.l;
  }

  get hsl() {
    return `hsl(${this.hue * 360}, ${this.saturation * 100}%, ${this.lightness * 100}%)`;
  }

  get hsla() {
    return `hsla(${this.hue * 360}, ${this.saturation * 100}%, ${this.lightness * 100}%, ${this.alpha})`;
  }

  get rgb() {
    return `rgb(${this.red}, ${this.green}, ${this.blue})`;
  }

  get rgba() {
    return `rgba(${this.red}, ${this.green}, ${this.blue}, ${this.alpha})`;
  }

  get hex() {
    return `#${this.red.toString(16).padStart(2, "0")}${this.green.toString(16).padStart(2, "0")}${this.blue.toString(16).padStart(2, "0")}`;
  }

  withAlpha(alpha: number): ColorValue {
    return new ColorValue({ ...this.color, a: alpha });
  }

  toJSON(): RGBColor | Color {
    return { ...this.color };
  }

  toString(hsl: boolean = false) {
    return hsl ? (this.alpha !== 1 ? this.hsla : this.hsl) : this.alpha !== 1 ? this.rgba : this.hex;
  }
}
