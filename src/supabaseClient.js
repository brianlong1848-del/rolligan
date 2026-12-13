// Supabase Realtime client for Rolligan web join (join-only, broadcast channels).
// Broadcast needs only the anon key — no DB tables or RLS are involved.
import { createClient } from '@supabase/supabase-js'

const env = import.meta.env ?? {}
const url = env.VITE_SUPABASE_URL
const anon = env.VITE_SUPABASE_ANON_KEY

/** Heartbeat every 8 s (the library's default is 25 s): a socket that died
 *  while the phone slept is noticed and replaced in seconds, not most of a minute. */
export const REALTIME_OPTS = { heartbeatIntervalMs: 8000, params: { eventsPerSecond: 10 } }

export const supabase =
  url && anon
    ? createClient(url, anon, { realtime: REALTIME_OPTS })
    : null

/** Channel name shared with the iOS host. Must match MULTIPLAYER.md. */
export const roomChannel = (code) => `rolligan:room:${code.toUpperCase()}`
