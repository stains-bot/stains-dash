import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "../../../../lib/session";

export function POST() {
  const res = NextResponse.redirect(new URL("/", process.env.BASE_URL), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
