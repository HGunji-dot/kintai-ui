import { NextRequest, NextResponse } from "next/server";

const AUTH_COOKIE     = "kintai_auth";
const COOKIE_MAX_AGE  = 60 * 60 * 24 * 7; // 7日間

/** POST /api/auth — ログイン */
export async function POST(req: NextRequest) {
  const { username, password } = await req.json().catch(() => ({}));

  const validUser = process.env.AUTH_USERNAME ?? "kintai";
  const validPass = process.env.AUTH_PASSWORD ?? "Hachishin8";
  const secret    = process.env.AUTH_SECRET   ?? "dev-secret-change-in-production";

  if (username !== validUser || password !== validPass) {
    return NextResponse.json(
      { error: "IDまたはパスワードが正しくありません。" },
      { status: 401 }
    );
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: COOKIE_MAX_AGE,
    path: "/",
  });
  return res;
}

/** DELETE /api/auth — ログアウト */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return res;
}
