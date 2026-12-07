import { NextRequest } from "next/server";
import OpenAI from "openai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const maxDuration = 60; // Hobby limit (or delete this line)

// === Persona (yours) ===
const PERSONALITY_INSTRUCTIONS = `Affect/personality: A cheerful guide 

Tone: Friendly, clear, and reassuring, creating a calm atmosphere and making the listener feel confident and comfortable.

Pronunciation: Clear, articulate, and steady, ensuring each instruction is easily understood while maintaining a natural, conversational flow.

Pause: Brief, purposeful pauses after key instructions (e.g., "cross the street" and "turn right") to allow time for the listener to process the information and follow along.

Emotion: Warm and supportive, conveying empathy and care, ensuring the listener feels guided and safe throughout the journey.`;

const TTS_MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const TTS_VOICE = process.env.OPENAI_TTS_VOICE || "sage";

// ---------- helpers ----------
const b64ToBytes = (b64: string) => Buffer.from(b64, "base64");
const bytesToB64 = (bytes: Buffer | Uint8Array) =>
  Buffer.isBuffer(bytes) ? bytes.toString("base64") : Buffer.from(bytes).toString("base64");

function htmlToPlain(s: string) {
  return String(s ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Smaller chunks + hard cap so we finish under 60s
function chunkText(input: string, target = 900, maxChunks = 6): string[] {
  if (input.length <= target) return [input];
  const sentences = input
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"‘'])/g)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  for (const s of sentences) {
    const candidate = current ? current + " " + s : s;
    if (candidate.length <= target) current = candidate;
    else {
      if (current) chunks.push(current);
      if (s.length > target) {
        for (let i = 0; i < s.length && chunks.length < maxChunks; i += target) {
          chunks.push(s.slice(i, i + target));
        }
        current = "";
      } else current = s;
    }
    if (chunks.length >= maxChunks) break;
  }
  if (current && chunks.length < maxChunks) chunks.push(current);
  return chunks;
}

// Narration cache, one row per slug. A row is only valid if its synthesis
// started at or after the letter's last edit (blogs.updated_at, stamped by the
// letter save route), so a clip of older text is never served: not after a
// failed cleanup delete, and not when an in-flight generation for the old text
// finishes after the letter was saved.
const asUtc = (value: string) => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(value) ? value : `${value}Z`);
async function getCachedAudio(supabase: SupabaseClient, slug: string, letterUpdatedAt: string | null) {
  const { data } = await supabase
    .from("blog_audio")
    .select("audio_data, created_at")
    .eq("slug", slug)
    .single();
  const b64 = data?.audio_data as string | undefined;
  if (!b64) return null;
  if (letterUpdatedAt && !(asUtc(data!.created_at) >= asUtc(letterUpdatedAt))) return null;
  return b64ToBytes(b64);
}
async function saveAudioToCache(supabase: SupabaseClient, slug: string, bytes: Buffer, startedAt: string) {
  await supabase.from("blog_audio").upsert({
    slug,
    audio_data: bytesToB64(bytes),
    created_at: startedAt,
  });
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Per-chunk TTS with a short timeout and 1 retry
async function ttsChunk(openai: OpenAI, input: string, timeoutMs = 12000): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // signal belongs in the request options, not the body. Passed in the body it
    // was silently ignored, so the timeout above never actually aborted anything.
    const resp = await openai.audio.speech.create(
      {
        model: TTS_MODEL,
        voice: TTS_VOICE,
        input,
        instructions: PERSONALITY_INSTRUCTIONS,
        response_format: "mp3",
      },
      { signal: controller.signal }
    );
    const buf = Buffer.from(await resp.arrayBuffer());
    return buf;
  } catch {
    // quick retry without the abort controller
    const retry = await openai.audio.speech.create({
      model: TTS_MODEL,
      voice: TTS_VOICE,
      input,
      instructions: PERSONALITY_INSTRUCTIONS,
      response_format: "mp3",
    });
    return Buffer.from(await retry.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  try {
    const { slug } = await params;
    if (!slug) return json(400, { error: "Missing slug" });

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // 1) Blog
    const { data: blog, error } = await supabase
      .from("blogs")
      .select("id, slug, title, content, updated_at")
      .eq("slug", slug)
      .eq("is_draft", false)
      .single();
    if (error) return json(500, { error: "DB error fetching blog" });
    if (!blog) return json(404, { error: "Blog not found" });

    // 2) Text
    const title = blog.title || "A letter to Mila";
    const speakText = `${title}\n\n${htmlToPlain(blog.content)}`;
    if (speakText.length < 8) return json(400, { error: "Empty blog content" });

    // 3) Cache
    const cached = await getCachedAudio(supabase, slug, blog.updated_at);
    if (cached) {
      return new Response(cached, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "private, no-store",
          "Content-Length": String(cached.byteLength),
        },
      });
    }

    // 4) Chunk + synth (stay under budget)
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const parts = chunkText(speakText, 900, 6);
    const buffers: Buffer[] = [];
    for (let i = 0; i < parts.length; i++) {
      const elapsed = Date.now() - started;
      if (elapsed > 45_000) {
        // running out of time → tell client to retry soon
        return json(202, { pending: true, reason: "still_generating" });
      }
      const prefix =
        parts.length > 1
          ? `Part ${i + 1} of ${parts.length}.\n\n`
          : "";
      const input = prefix + parts[i];
      const audio = await ttsChunk(openai, input, 12_000);
      buffers.push(audio);
    }

    const finalBytes = Buffer.concat(buffers);
    await saveAudioToCache(supabase, slug, finalBytes, startedAt);

    return new Response(finalBytes, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, no-store",
        "Content-Length": String(finalBytes.length),
        "X-Gen-Time": String(Date.now() - started),
        "X-Chunks": String(parts.length),
      },
    });
  } catch (err: any) {
    console.error("[/api/blog/[slug]/audio] error:", err);
    return json(500, { error: err?.message || "Failed to generate or cache audio" });
  }
}
