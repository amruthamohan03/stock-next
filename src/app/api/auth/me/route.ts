import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { relayInfoFor } from "@/lib/relay-token";

/**
 * Who the bearer token belongs to.
 *
 * The mobile app calls this on launch to decide whether its stored token is
 * still good: a 401 means "show the login screen", a 200 means "go straight in"
 * and refreshes the cached user (name, role) in one call. It also hands out a
 * fresh Google Sheet relay token, so a phone that visits the office Wi-Fi now
 * and then never lets its remote access lapse.
 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Your session has expired. Please sign in again." },
      { status: 401 }
    );
  }
  return NextResponse.json({
    success: true,
    message: "",
    user: session,
    relay: await relayInfoFor(session),
  });
}
