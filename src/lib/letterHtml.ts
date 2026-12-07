import { htmlToDOM, type DOMNode, type Element } from 'html-react-parser';

// Markup the draft letter editor (Tiptap StarterKit) can represent. Anything
// else would be silently dropped when the editor loads it, so it is refused.
const EDITABLE_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
  'h2', 'ul', 'ol', 'li', 'blockquote', 'a', 'code', 'pre', 'hr',
]);

export const MAX_LETTER_HTML_LENGTH = 200_000;

// Attributes the editor's schema keeps (tiptap StarterKit 3.x); any other
// attribute (class, id, data-*, style, on*...) would be stripped on load even
// when the tag itself is editable. A code block keeps one `language-*` class on
// the <code> directly inside <pre>; inline <code> keeps none.
const EDITABLE_ATTRIBUTES: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel', 'class', 'title']),
  ol: new Set(['start', 'type']),
};

// Parsed with the same HTML parser the letter page renders with, so quoting and
// stray `<` in text are handled the way the page itself handles them.
export function hasForeignMarkup(html: string) {
  const isForeign = (nodes: DOMNode[]): boolean => nodes.some(node => {
    if (node.type === 'text' || node.type === 'comment') return false;
    if (node.type !== 'tag') return true; // script, style, cdata, doctype...
    const element = node as Element;
    if (!EDITABLE_TAGS.has(element.name)) return true;
    const allowed = EDITABLE_ATTRIBUTES[element.name];
    for (const [attribute, value] of Object.entries(element.attribs)) {
      if (allowed?.has(attribute)) continue;
      const codeBlockLanguage = element.name === 'code' && attribute === 'class'
        && /^language-\S+$/.test(value.trim()) && (element.parent as Element | null)?.name === 'pre';
      if (!codeBlockLanguage) return true;
    }
    return isForeign(element.children as DOMNode[]);
  });
  return isForeign(htmlToDOM(html)) || /javascript:/i.test(html);
}

// Markup that must never be stored in a letter body, whichever editor wrote it:
// active content, page-level tags, inline event handlers, and script URLs.
const UNSAFE_TAGS = /<\s*\/?\s*(script|iframe|object|embed|style|link|meta|base|form|input|button|textarea|select|svg|math)\b/i;

export function hasUnsafeMarkup(html: string) {
  return UNSAFE_TAGS.test(html) || /\son[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i.test(html);
}
