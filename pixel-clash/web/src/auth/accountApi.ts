import type { Session } from "@supabase/supabase-js";

const configured = import.meta.env.VITE_SERVER_URL?.trim()
  || import.meta.env.VITE_SOCKET_URL?.trim()
  || (import.meta.env.DEV ? "http://localhost:3001" : "https://pixel-clash-vvr5.onrender.com");

export const SERVER_URL = (() => {
  try {
    const url = new URL(configured);
    const normalizedPath = url.pathname.replace(/\/socket\.io\/?$/, "").replace(/\/+$/, "");
    url.pathname = normalizedPath || "/";
    url.search = "";
    url.hash = "";
    return url.origin + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return configured.replace(/\/+$/, "");
  }
})();

export async function accountRequest<T>(session: Session, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${SERVER_URL}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      ...init?.headers,
    },
  });
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json") && !contentType.includes("+json")) {
    if (!response.ok) throw new Error(`Account request failed (${response.status}).`);
    throw new Error("Account service returned an unexpected response.");
  }
  const result: unknown = await response.json();
  if (!response.ok) {
    const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
      ? result.error
      : `Account request failed (${response.status}).`;
    throw new Error(message);
  }
  return result as T;
}
