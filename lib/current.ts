import { cookies } from "next/headers";
import { SESSION_COOKIE, unseal } from "./session";

export async function currentSession() {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return value ? unseal(value) : null;
}
