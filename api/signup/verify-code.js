import { verify, sign, hashCode, getClientIp } from './_util.js'
import { overLimit } from '../_lib/guard.js'

const MAX_TRIES_PER_CODE = 6

const VERIFIED_TTL_MS = 15 * 60 * 1000

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ success: false, message: 'Method not allowed' })
  }

  const { token, code } = req.body || {}
  const payload = verify(token)
  if (!payload) {
    return res.status(400).json({ success: false, message: 'Your session has expired, please start again.' })
  }
  // A 6-digit code must not be guessable: limit tries per code, per email
  // (so asking for new codes does not reset it) and per network address.
  if (
    (await overLimit(`try-code:${payload.codeHash}`, MAX_TRIES_PER_CODE, 15 * 60)) ||
    (await overLimit(`try-email:${String(payload.email).toLowerCase()}`, 20, 60 * 60)) ||
    (await overLimit(`try-ip:${getClientIp(req)}`, 40, 60 * 60))
  ) {
    return res.status(429).json({ success: false, message: 'Too many attempts. Please wait a while, then request a new code.' })
  }
  if (!payload.codeHash || hashCode(payload.email, String(code || '').trim()) !== payload.codeHash) {
    return res.status(400).json({ success: false, message: 'Code is wrong, please try again.' })
  }

  const verifiedToken = sign({ email: payload.email, verified: true, exp: Date.now() + VERIFIED_TTL_MS })

  return res.status(200).json({
    success: true,
    message: 'Email is successfully validated.',
    token: verifiedToken,
  })
}
