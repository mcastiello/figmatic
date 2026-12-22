import { tokenIdentifier } from "./token-names";

const imageFillPattern = /var\(--figmatic-image-fill-((?:[a-zA-Z\d]|_[\da-f]{1,6}_)+), none\)/;
const rasterDataUrl = /^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[a-zA-Z\d+/]+={0,2}$/;

/**
 * Builds the CSS placeholder used for an image fill before the asset is downloaded.
 * @param {string} ref The raster image reference supplied by Figma.
 * @returns {string} A CSS custom property reference with a transparent fallback.
 */
export function imageFillReference(ref: string): string {
  return `var(--figmatic-image-fill-${tokenIdentifier(ref)}, none)`;
}

/**
 * Checks whether generated CSS contains image fill placeholders.
 * @param {string} css The generated component stylesheet.
 * @returns {boolean} Whether the stylesheet references at least one raster image.
 */
export function hasImageFills(css: string): boolean {
  return imageFillPattern.test(css);
}

/**
 * Replaces image fill placeholders with self-contained raster URLs.
 * @param {string} css The stylesheet containing image fill placeholders.
 * @param {ReadonlyMap<string, string>} images The downloaded base64 data URLs keyed by Figma image reference.
 * @returns {string} The CSS with embedded rasters and empty fallbacks for unavailable images.
 */
export function resolveImageFills(css: string, images: ReadonlyMap<string, string>): string {
  return css.replace(new RegExp(imageFillPattern.source, "g"), (_match, encoded: string) => {
    const ref = encoded.replace(/_([\da-f]{1,6})_/g, (part, hexadecimal: string) => {
      const codePoint = Number.parseInt(hexadecimal, 16);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : part;
    });
    const data = images.get(ref);
    return data && rasterDataUrl.exec(data)?.[0] === data ? `url("${data}")` : "none";
  });
}
