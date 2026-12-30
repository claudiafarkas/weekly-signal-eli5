"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { OPERATOR_COOKIE, operatorCookieOptions } from "@/lib/operator";

export async function leaveDesk() {
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, "", { ...operatorCookieOptions(), maxAge: 0 });
  redirect("/operator/login");
}
