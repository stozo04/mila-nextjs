import { createClient as createServiceClient } from '@supabase/supabase-js';
import { authorizeAdmin } from '@/utils/supabase/server';
import { hasUnsafeMarkup, MAX_LETTER_HTML_LENGTH } from '@/lib/letterHtml';

// Saves a letter's body, draft or published, without changing is_draft.
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const supabase = await authorizeAdmin();
  if (supabase instanceof Response) return supabase;
  const { slug } = await params;
  if (!/^[a-z0-9_-]{1,200}$/i.test(slug)) {
    return Response.json({ error: 'Invalid letter slug.' }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const html = body?.html;
  if (typeof html !== 'string' || html.length > MAX_LETTER_HTML_LENGTH) {
    return Response.json({ error: 'The letter text is missing or too long.' }, { status: 400 });
  }
  if (hasUnsafeMarkup(html)) {
    return Response.json({ error: 'The letter contains scripts, embeds, or event handlers, which letters cannot store.' }, { status: 400 });
  }
  // updated_at marks the edit so the audio route never serves narration that
  // started before it (blogs.updated_at is UTC without a zone).
  const { data: blog, error } = await supabase.from('blogs')
    .update({ content: html, updated_at: new Date().toISOString() }).eq('slug', slug).select('*').maybeSingle();
  if (error) return Response.json({ error: 'Unable to save the letter. Your text is still in the editor; try again.' }, { status: 500 });
  if (!blog) return Response.json({ error: 'This letter is unavailable. Copy your text, then reload the page.' }, { status: 404 });
  if (!blog.is_draft) await discardNarration(slug);
  return Response.json({ blog }, { headers: { 'Cache-Control': 'no-store' } });
}

// Cleanup only: the audio route already ignores a clip older than the edit, so a
// failed delete cannot replay old text. blog_audio is service-role only.
async function discardNarration(slug: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return console.error('Letter saved but narration cache not cleared: SUPABASE_SERVICE_ROLE_KEY is not set.');
  const { error } = await createServiceClient(url, key, { auth: { persistSession: false } })
    .from('blog_audio').delete().eq('slug', slug);
  if (error) console.error('Letter saved but narration cache not cleared:', error.message);
}
