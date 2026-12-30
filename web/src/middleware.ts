import { NextResponse, type NextRequest } from "next/server";

import { OPERATOR_COOKIE, operatorCookieIsValid, operatorSecrets } from "@/lib/operator";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isOperatorPage = pathname === "/operator" || pathname.startsWith("/operator/");
  const isLoginPage = pathname === "/operator/login";
  const isOperatorApi = pathname.startsWith("/api/operator/");
  const isLoginApi = pathname === "/api/operator/login";

  if (!isOperatorPage && !isOperatorApi) {
    return NextResponse.next();
  }
  if (isLoginPage || isLoginApi) {
    return NextResponse.next();
  }

  const secrets = operatorSecrets();
  const cookie = request.cookies.get(OPERATOR_COOKIE)?.value;
  const allowed = secrets ? await operatorCookieIsValid(cookie, secrets.session) : false;
  if (allowed) {
    return NextResponse.next();
  }

  if (isOperatorApi) {
    return NextResponse.json({ ok: false, error: "The operator gate is closed." }, { status: 401 });
  }

  const login = request.nextUrl.clone();
  login.pathname = "/operator/login";
  login.search = "";
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/operator", "/operator/:path*", "/api/operator/:path*"],
};
