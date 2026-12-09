export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// must match the message thrown by assertNotBlacklisted() on the server
const BLACKLISTED = "You are blacklisted and can't use the dashboard.";
const MAIN_SITE = "https://stains.bot";

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // a blacklisted user is sent back to the main website from any page
    if (res.status === 403 && data.error === BLACKLISTED) location.replace(MAIN_SITE);
    throw new ApiError(res.status, data.error ?? "Something went wrong.");
  }
  return data as T;
}
