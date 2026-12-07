// Markup the draft letter editor (Tiptap StarterKit) can represent. Anything
// else would be silently dropped when the editor loads it, so it is refused.
const EDITABLE_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
  'h2', 'ul', 'ol', 'li', 'blockquote', 'a', 'code', 'pre', 'hr',
]);

export const MAX_LETTER_HTML_LENGTH = 200_000;

// Attributes the editor's schema keeps; any other attribute (class, id, data-*,
// style...) would be stripped on load even when the tag itself is editable.
const EDITABLE_ATTRIBUTES: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel']),
  ol: new Set(['start', 'type']),
};

export function hasForeignMarkup(html: string) {
  for (const [, tag, attributes] of html.matchAll(/<\/?\s*([a-z][a-z0-9-]*)([^>]*)>?/gi)) {
    const name = tag.toLowerCase();
    if (!EDITABLE_TAGS.has(name)) return true;
    const allowed = EDITABLE_ATTRIBUTES[name];
    for (const [, attribute] of attributes.matchAll(/([^\s"'=<>\/]+)\s*(?:=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)) {
      if (!allowed?.has(attribute.toLowerCase())) return true;
    }
  }
  return /\sstyle\s*=|\son[a-z]+\s*=|javascript:/i.test(html);
}

// Markup that must never be stored in a letter body, whichever editor wrote it:
// active content, page-level tags, inline event handlers, and script URLs.
const UNSAFE_TAGS = /<\s*\/?\s*(script|iframe|object|embed|style|link|meta|base|form|input|button|textarea|select|svg|math)\b/i;

export function hasUnsafeMarkup(html: string) {
  return UNSAFE_TAGS.test(html) || /\son[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i.test(html);
}
