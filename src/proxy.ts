import { NextRequest, NextResponse } from "next/server";

const AUTH_COOKIE = "kintai_auth";
const LOGIN_PATH  = "/login";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // ログインページと認証APIは認証不要
  if (pathname === LOGIN_PATH || pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  const token   = req.cookies.get(AUTH_COOKIE)?.value;
  const secret  = process.env.AUTH_SECRET;

  if (!secret) {
    // 環境変数が未設定の場合は開発用にそのまま通す
    return NextResponse.next();
  }

  if (token !== secret) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = LOGIN_PATH;
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // _next/static, _next/image, favicon.ico, public ファイルは除外
    "/((?!_next/static|_next/image|favicon.ico|template\\.xlsx).*)",
  ],
};
