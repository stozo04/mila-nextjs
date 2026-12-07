// Move journey photos that were uploaded to the wrong month into the right one.
//
// Picks the photos in birthday/<from>/ whose upload time falls in [--since, --until],
// refuses to touch anything unless exactly --expect photos match, and previews by default.
// Rerunnable: photos already moved are counted, not moved twice.
//
// Preview: node scripts/move-journey-photos.mjs --from <slug> --to <slug> --since <ISO> --until <ISO> --expect <n>
// Apply:   add --apply
// In a Claude cloud session, prefix with NODE_USE_ENV_PROXY=1 so fetch goes through the proxy.
//
// Afterwards run Admin > Build search index: it drops index entries (and faces) for the
// old paths and indexes the photos at their new paths.
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const BUCKET = 'mila_storage_bucket';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const { values } = parseArgs({ options: {
  from: { type: 'string' }, to: { type: 'string' },
  since: { type: 'string' }, until: { type: 'string' },
  expect: { type: 'string' }, apply: { type: 'boolean' },
} });
const since = Date.parse(values.since ?? '');
const until = Date.parse(values.until ?? '');
const expected = Number(values.expect);
if (!SLUG.test(values.from ?? '') || !SLUG.test(values.to ?? '') || values.from === values.to
  || Number.isNaN(since) || Number.isNaN(until) || since > until || !Number.isInteger(expected) || expected < 1) {
  console.error('Usage: node scripts/move-journey-photos.mjs --from <slug> --to <slug> --since <ISO time> --until <ISO time> --expect <count> [--apply]');
  process.exit(1);
}

try { process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url))); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key, MILA_ADMIN_EMAIL: email, MILA_ADMIN_PASSWORD: password } = process.env;
if (!url || !key) { console.error('Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.'); process.exit(1); }
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
if (email && password) {
  // On your own machine: sign in as the Mila admin.
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) { console.error(`Sign-in failed: ${signInError.message}`); process.exit(1); }
  const { data: isAdmin } = await client.rpc('is_mila_admin');
  if (isAdmin !== true) { console.error('This account is not the Mila admin.'); process.exit(1); }
} else {
  // In a Claude cloud session: no password here. The session's network proxy swaps in the
  // service-role key saved as a network secret for the Supabase host; without it every read
  // below comes back empty, the counts cannot match, and nothing is moved.
  console.log('No admin login configured: relying on the network secret for the Supabase host.');
}

const { data: card } = await client.from('journey_cards').select('slug').eq('slug', values.to).maybeSingle();
if (!card) { console.error(`No month "${values.to}" exists.`); process.exit(1); }

async function inWindow(slug) {
  const { data, error } = await client.storage.from(BUCKET).list(`birthday/${slug}`, { limit: 10000 });
  if (error) { console.error(`Unable to list birthday/${slug}: ${error.message}`); process.exit(1); }
  return data.filter(file => file.id && Date.parse(file.created_at) >= since && Date.parse(file.created_at) <= until)
    .map(file => file.name);
}

const toMove = await inWindow(values.from);
const destination = new Set((await client.storage.from(BUCKET).list(`birthday/${values.to}`, { limit: 10000 })).data?.map(file => file.name));
const alreadyMoved = (await inWindow(values.to)).length;
console.log(`birthday/${values.from} → birthday/${values.to}: ${toMove.length} to move, ${alreadyMoved} already moved, ${expected} expected.`);
if (toMove.length + alreadyMoved !== expected) {
  console.error('Counts do not match --expect. Nothing was moved; check the time window.');
  process.exit(1);
}
const clash = toMove.filter(name => destination.has(name));
if (clash.length) { console.error(`Already in the destination, not moved: ${clash.join(', ')}`); process.exit(1); }
if (!values.apply) { console.log('Preview only. Rerun with --apply to move them.'); process.exit(0); }

let moved = 0;
for (const name of toMove) {
  const { error } = await client.storage.from(BUCKET).move(`birthday/${values.from}/${name}`, `birthday/${values.to}/${name}`);
  if (error) { console.error(`Stopped at ${name}: ${error.message}. ${moved} moved; rerun the same command to continue.`); process.exit(1); }
  moved++;
  if (moved % 10 === 0 || moved === toMove.length) console.log(`Moved ${moved} of ${toMove.length}`);
}
console.log('Done. Now run Admin > Build search index to re-index the moved photos.');
