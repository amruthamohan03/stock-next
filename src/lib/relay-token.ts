import { SignJWT } from "jose";
import type { SessionUser } from "@/lib/session";

/**
 * Tokens for the Google Sheet relay (`sheet-relay/Code.gs`).
 *
 * When the phone can't reach this PC it talks to a Google Apps Script web app
 * instead. That script has to know who is submitting, but it must never hold
 * AUTH_SECRET (which signs real sessions), so it gets its own secret:
 * RELAY_SECRET, pasted into the script's properties. A token signed with it is
 * only good for the relay — the middleware and getSession() ignore it.
 *
 * The phone picks a token up whenever it signs in or opens the app on the
 * office Wi-Fi, so it keeps working remotely for RELAY_MAX_AGE after that.
 */
export const RELAY_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const AUDIENCE = "sheet-relay";

export type RelayInfo = { url: string; token: string; expiresAt: string };

/** null when the relay isn't configured — the phone then just stays LAN-only. */
export async function relayInfoFor(user: SessionUser): Promise<RelayInfo | null> {
  const secret = process.env.RELAY_SECRET;
  const url = process.env.SHEET_RELAY_URL;
  if (!secret || secret.length < 16 || !url) return null;

  const token = await new SignJWT({
    uid: user.id,
    username: user.username,
    name: user.fullName || user.username,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${RELAY_MAX_AGE}s`)
    .sign(new TextEncoder().encode(secret));

  return { url, token, expiresAt: new Date(Date.now() + RELAY_MAX_AGE * 1000).toISOString() };
}
