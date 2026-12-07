// Markup the draft letter editor (Tiptap StarterKit) can represent. Anything
// else would be silently dropped when the editor loads it, so it is refused.
const EDITABLE_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
  'h2', 'ul', 'ol', 'li', 'blockquote', 'a', 'code', 'pre', 'hr',
]);

export const MAX_LETTER_HTML_LENGTH = 200_000;

// Attributes the editor's schema keeps (tiptap StarterKit 3.x); any other
// attribute (class, id, data-*, ...) would be stripped on load even when the
// tag itself is editable. A code block keeps one `language-*` class on the
// <code> directly inside <pre>; inline <code> keeps none.
const EDITABLE_ATTRIBUTES: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel', 'class', 'title']),
  ol: new Set(['start', 'type']),
};
const ATTRIBUTE = /([^\s"'=<>\/]+)\s*(?:=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;

export function hasForeignMarkup(html: string) {
  for (const match of html.matchAll(/<\/?\s*([a-z][a-z0-9-]*)([^>]*)>?/gi)) {
    const name = match[1].toLowerCase();
    if (!EDITABLE_TAGS.has(name)) return true;
    const allowed = EDITABLE_ATTRIBUTES[name];
    for (const [, attribute, rawValue = ''] of match[2].matchAll(ATTRIBUTE)) {
      const key = attribute.toLowerCase();
      if (allowed?.has(key)) continue;
      const value = rawValue.replace(/^["']|["']$/g, '').trim();
      const codeBlockLanguage = name === 'code' && key === 'class' && /^language-[^\s]+$/.test(value)
        && /<pre\b[^>]*>\s*$/i.test(html.slice(0, match.index));
      if (!codeBlockLanguage) return true;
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
