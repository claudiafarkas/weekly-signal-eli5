// Server-only operator gate. One shared secret, one signed cookie.
// Full accounts stay later. The secret never reaches the browser.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const OPERATOR_COOKIE = "ws_operator";
const SESSION_SECONDS = 60 * 60 * 24 * 7;

export type OperatorSecrets = { gate: string; session: string };

export function operatorSecrets(): OperatorSecrets | null {
  const gate = process.env.OPERATOR_GATE_SECRET?.trim() ?? "";
  const session = process.env.OPERATOR_SESSION_SECRET?.trim() || gate;
  return gate && session ? { gate, session } : null;
}

export function secretsMatch(given: string, expected: string): boolean {
  const left = encoder.encode(given);
  const right = encoder.encode(expected);
  if (left.length !== right.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left[i] ^ right[i];
  }
  return diff === 0;
}

export async function createOperatorCookie(sessionSecret: string): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = `v1.${expires}`;
  const signature = await hmacHex(sessionSecret, payload);
  return `${payload}.${signature}`;
}

export async function operatorCookieIsValid(
  value: string | undefined,
  sessionSecret: string,
): Promise<boolean> {
  if (!value) {
    return false;
  }
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return false;
  }
  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires * 1000 <= Date.now()) {
    return false;
  }
  const payload = `v1.${parts[1]}`;
  const expected = await hmacHex(sessionSecret, payload);
  return secretsMatch(parts[2], expected);
}

export function operatorCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  };
}

export async function operatorPageAllowed(): Promise<boolean> {
  const secrets = operatorSecrets();
  const jar = await cookies();
  return secrets
    ? operatorCookieIsValid(jar.get(OPERATOR_COOKIE)?.value, secrets.session)
    : false;
}

export async function requireOperatorPage(): Promise<void> {
  if (!(await operatorPageAllowed())) {
    redirect("/operator/login");
  }
}

const encoder = new TextEncoder();

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
