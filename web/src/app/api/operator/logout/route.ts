import { cookies } from "next/headers";

import { OPERATOR_COOKIE, operatorCookieOptions } from "@/lib/operator";

export async function POST() {
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, "", { ...operatorCookieOptions(), maxAge: 0 });
  return Response.json({ ok: true });
}
