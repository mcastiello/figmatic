const htmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escapes a value for insertion into HTML markup.
 * @param {string} value Authored markup text or attribute value.
 * @returns {string} HTML-escaped value.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

/**
 * Encodes one selection for a comma-separated variant attribute.
 * @param {string} value Selected variant value.
 * @returns {string} Value with embedded commas and backslashes escaped.
 */
export function formatVariantAttributeValue(value: string): string {
  return value.replace(/[\\,]/g, "\\$&");
}

/**
 * Encodes a selected variant for interpolation into an HTML attribute.
 * @param {string} value Selected variant value.
 * @returns {string} Encoded and HTML-escaped value.
 */
export function escapeVariantAttributeValue(value: string): string {
  return escapeHtml(formatVariantAttributeValue(value));
}

/**
 * Reads ordered selections from a variant attribute.
 * @param {string} value Attribute text.
 * @returns {string[]} Selections with escape sequences decoded.
 */
export function parseVariantAttribute(value: string): string[] {
  return Array.from(value.matchAll(/(?:\\[,\\]|[^,])+/g), ([field]) => field.replace(/\\([,\\])/g, "$1").trim()).filter(
    Boolean,
  );
}
