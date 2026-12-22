import type { TextField } from "../types";

// Keep names independent of the export environment, where HTMLElement may be unavailable.
const reservedProperties = new Set(
  `
  constructor proto prototype toString toLocaleString valueOf hasOwnProperty isPrototypeOf propertyIsEnumerable
  connectedCallback disconnectedCallback adoptedCallback attributeChangedCallback connectedMoveCallback
  formAssociatedCallback formDisabledCallback formResetCallback formStateRestoreCallback
  observedAttributes textBindings setVariant getVariant getChildInstance template styles selectVariant matchVariant variantSelectors
  variantOptions hasInteractiveVariants
  getTextValue setTextValue instanceAttributes hasVariantContent activeVariantIndex selectedVariantIndex prepareTemplate managesEditableBindings refreshVariantAttributes

  accessKey accessKeyLabel autocapitalize dir draggable hidden inert innerText lang offsetHeight offsetLeft
  offsetParent offsetTop offsetWidth outerText popover spellcheck title translate writingSuggestions
  attachInternals click hidePopover showPopover togglePopover
  attributes classList className clientHeight clientLeft clientTop clientWidth currentCSSZoom id innerHTML localName
  namespaceURI outerHTML ownerDocument part prefix scrollHeight scrollLeft scrollTop scrollWidth shadowRoot slot tagName
  attachShadow checkVisibility closest computedStyleMap getAttribute getAttributeNS getAttributeNames getAttributeNode
  getAttributeNodeNS getBoundingClientRect getClientRects getElementsByClassName getElementsByTagName
  getElementsByTagNameNS getHTML hasAttribute hasAttributeNS hasAttributes hasPointerCapture insertAdjacentElement
  insertAdjacentHTML insertAdjacentText matches releasePointerCapture removeAttribute removeAttributeNS removeAttributeNode
  requestFullscreen requestPointerLock scroll scrollBy scrollIntoView scrollTo setAttribute setAttributeNS
  setAttributeNode setAttributeNodeNS setHTMLUnsafe setPointerCapture toggleAttribute webkitMatchesSelector
  baseURI childNodes firstChild isConnected lastChild nextSibling nodeName nodeType nodeValue parentElement parentNode
  previousSibling textContent appendChild cloneNode compareDocumentPosition contains getRootNode hasChildNodes
  insertBefore isDefaultNamespace isEqualNode isSameNode lookupNamespaceURI lookupPrefix normalize removeChild replaceChild
  addEventListener dispatchEvent removeEventListener animate getAnimations after before remove replaceWith
  nextElementSibling previousElementSibling childElementCount children firstElementChild lastElementChild
  append prepend moveBefore querySelector querySelectorAll replaceChildren assignedSlot attributeStyleMap style
  contentEditable enterKeyHint inputMode isContentEditable autofocus dataset nonce tabIndex blur focus role
  ariaAtomic ariaAutoComplete ariaBrailleLabel ariaBrailleRoleDescription ariaBusy ariaChecked ariaColCount ariaColIndex
  ariaColIndexText ariaColSpan ariaCurrent ariaDescription ariaDisabled ariaExpanded ariaHasPopup ariaHidden ariaInvalid
  ariaKeyShortcuts ariaLabel ariaLevel ariaLive ariaModal ariaMultiLine ariaMultiSelectable ariaOrientation ariaPlaceholder
  ariaPosInSet ariaPressed ariaReadOnly ariaRequired ariaRoleDescription ariaRowCount ariaRowIndex ariaRowIndexText
  ariaRowSpan ariaSelected ariaSetSize ariaSort ariaValueMax ariaValueMin ariaValueNow ariaValueText
  onabort onanimationcancel onanimationend onanimationiteration onanimationstart onauxclick onbeforeinput
  onbeforetoggle onblur oncancel oncanplay oncanplaythrough onchange onclick onclose oncontextlost oncontextmenu
  oncontextrestored oncopy oncuechange oncut ondblclick ondrag ondragend ondragenter ondragleave ondragover ondragstart
  ondrop ondurationchange onemptied onended onerror onfocus onformdata onfullscreenchange onfullscreenerror
  ongotpointercapture oninput oninvalid onkeydown onkeypress onkeyup onload onloadeddata onloadedmetadata onloadstart
  onlostpointercapture onmousedown onmouseenter onmouseleave onmousemove onmouseout onmouseover onmouseup onpaste onpause
  onplay onplaying onpointercancel onpointerdown onpointerenter onpointerleave onpointermove onpointerout onpointerover
  onpointerup onprogress onratechange onreset onresize onscroll onscrollend onsecuritypolicyviolation onseeked onseeking
  onselect onselectionchange onselectstart onslotchange onstalled onsubmit onsuspend ontimeupdate ontoggle ontouchcancel
  ontouchend ontouchmove ontouchstart ontransitioncancel ontransitionend ontransitionrun ontransitionstart onvolumechange
  onwaiting onwebkitanimationend onwebkitanimationiteration onwebkitanimationstart onwebkittransitionend onwheel
  `
    .trim()
    .toLowerCase()
    .split(/\s+/),
);

const inputProperties = new Set(
  "nativeinput value defaultvalue placeholder name disabled readonly required form validity validationmessage willvalidate selectionstart selectionend selectiondirection select setselectionrange setrangetext checkvalidity reportvalidity setcustomvalidity reset".split(
    " ",
  ),
);

/**
 * Creates the matching attribute and property names for a generated text field.
 * @param {string[]} words The normalized words from the Figma layer name.
 * @returns {TextField} The kebab-case data attribute and camel-case property.
 */
function names([first, ...rest]: string[]): TextField {
  return {
    attribute: `data-${[first, ...rest].join("-")}`,
    property: first + rest.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(""),
  };
}

/**
 * Allocates a generated text field name that can coexist with the component and DOM APIs.
 * @param {string} label The Figma text layer name.
 * @param {ReadonlySet<string>} attributes Generated attribute names already in use.
 * @param {ReadonlySet<string>} properties Generated property names already in use.
 * @param {boolean} input Whether the component has the editable textbox API.
 * @returns {TextField} The available data attribute and property names.
 */
export function textFieldName(
  label: string,
  attributes: ReadonlySet<string>,
  properties: ReadonlySet<string>,
  input = false,
): TextField {
  const words = label
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z\d]+/g) ?? ["text"];
  const proposed = names(words);
  const blocked =
    /^\d/.test(words[0]) || words[0] === "figma" || reservedProperties.has(proposed.property.toLowerCase());
  const base = blocked ? names(["text", ...words]) : proposed;
  const property = base.property.toLowerCase();
  if (property === "input" || (input && inputProperties.has(property))) {
    base.property = names(["text", ...words]).property;
  }
  let field = base;
  for (let suffix = 2; attributes.has(field.attribute) || properties.has(field.property); suffix++) {
    field = { attribute: `${base.attribute}-${suffix}`, property: `${base.property}${suffix}` };
  }
  return field;
}
