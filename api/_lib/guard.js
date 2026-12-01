// Abuse limits for the public form endpoints.
//
// Counts live in the same Upstash (KV) database the signup already uses, so a
// limit holds across serverless instances. If the database is not reachable the
// per-instance counter in tools.js is used instead: a storage problem must not
// stop real visitors from signing up or contacting us.
import { rateLimited } from './tools.js'

async function kv(...args) {
  const url = process.env.SIGNUP_DB_KV_REST_API_URL
  const token = process.env.SIGNUP_DB_KV_REST_API_TOKEN
  if (!url || !token) throw new Error('KV not configured')
  const res = await fetch(`${url}/${args.map(encodeURIComponent).join('/')}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(2500),
  })
  if (!res.ok) throw new Error(`KV HTTP ${res.status}`)
  return (await res.json()).result
}

/** Counts one use of `key`; true once more than `max` happen inside the window. */
export async function overLimit(key, max, windowSeconds) {
  try {
    const count = Number(await kv('INCR', `limit:${key}`))
    if (!Number.isFinite(count)) throw new Error('KV returned no count')
    // Set the expiry on the first use only, so the window does not keep moving.
    if (count === 1) await kv('EXPIRE', `limit:${key}`, String(windowSeconds))
    return count > max
  } catch (err) {
    console.warn('guard: falling back to in-memory limit:', err.message)
    return rateLimited(`guard:${key}`, max, windowSeconds * 1000)
  }
}
