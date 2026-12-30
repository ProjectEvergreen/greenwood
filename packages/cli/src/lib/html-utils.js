import { parse, HTMLElement, TextNode } from "node-html-parser";
import { parse as parseDocument } from "parse5";

// Parse HTML while preserving comments, whitespace, and raw-text contents.
function parseHtml(contents) {
  return parse(contents, {
    comment: true,
    blockTextElements: { script: true, style: true, textarea: true, title: true },
  });
}

// Parse a page or layout, adding the <html>, <head> and <body> tags a browser would infer when a document omits them.
// parse5 only decides where the head and body start and end, the markup itself is kept as authored.
// Fragments, meaning no doctype and none of those tags, are not documents and are left alone.
// https://html.spec.whatwg.org/multipage/syntax.html#optional-tags
function parseHtmlDocument(contents) {
  const root = parseHtml(contents);
  const hasAllTags = root.querySelector("head") && root.querySelector("body");

  if (hasAllTags || !/<(!doctype|html|head|body)\b/i.test(contents)) {
    return root;
  }

  const document = parseDocument(contents, { sourceCodeLocationInfo: true });
  const html = document.childNodes.find((node) => node.nodeName === "html");
  const head = html.childNodes.find((node) => node.nodeName === "head");
  const body = html.childNodes.find((node) => node.nodeName === "body");
  const isDocument =
    document.childNodes.some((node) => node.nodeName === "#documentType") ||
    [html, head, body].some((node) => node?.sourceCodeLocation);

  // <frameset> documents have no <body>
  if (!isDocument || !body) {
    return root;
  }

  const getSource = ({ startOffset, endOffset }) => contents.slice(startOffset, endOffset);
  const getStartTag = (node) =>
    node.sourceCodeLocation?.startTag
      ? getSource(node.sourceCodeLocation.startTag)
      : `<${node.nodeName}>`;
  const headContents = head.childNodes.map((node) => getSource(node.sourceCodeLocation)).join("");
  const bodyStart =
    body.sourceCodeLocation?.startTag.endOffset ??
    Math.min(
      contents.length,
      ...body.childNodes.map((node) => node.sourceCodeLocation.startOffset),
    );
  const bodyEnd =
    body.sourceCodeLocation?.endTag?.startOffset ??
    html.sourceCodeLocation?.endTag?.startOffset ??
    contents.length;

  return parseHtml(
    `${getStartTag(html)}<head>${headContents}</head>${getStartTag(body)}${contents.slice(bodyStart, bodyEnd)}</body></html>`,
  );
}

// Assign raw text without reparsing JavaScript, CSS, or replacement tokens as HTML.
function setHtmlText(element, contents) {
  element.set_content(new TextNode(contents));
}

// Create an element with attributes and optional raw-text contents.
// Attributes can be an object, or a raw string (e.g. `rawAttrs`) to keep them exactly as authored.
function createHtmlElement(tagName, attributes = {}, contents = undefined) {
  const isRawAttributes = typeof attributes === "string";
  const element = new HTMLElement(tagName, {}, isRawAttributes ? attributes : "");

  if (!isRawAttributes) {
    element.setAttributes(attributes);
  }

  if (contents !== undefined) {
    setHtmlText(element, contents);
  }

  return element;
}

// Append or prepend nodes to the first matching element and serialize the HTML.
function insertHtml(contents, nodes, selector = "head", prepend = false) {
  const root = parseHtml(contents);
  const target = root.querySelector(selector);
  const elements = Array.isArray(nodes) ? nodes : [nodes];

  if (!target) {
    return contents;
  }

  if (prepend) {
    target.prepend(...elements);
  } else {
    target.append(...elements);
  }

  return root.toString();
}

// Remove temporary data-gwd-opt attributes from elements and serialize the HTML.
function removeOptimizationAttributes(contents) {
  const root = parseHtml(contents);
  for (const node of root.querySelectorAll("[data-gwd-opt]")) {
    node.removeAttribute("data-gwd-opt");
  }
  return root.toString();
}

export {
  parseHtml,
  parseHtmlDocument,
  setHtmlText,
  createHtmlElement,
  insertHtml,
  removeOptimizationAttributes,
};
