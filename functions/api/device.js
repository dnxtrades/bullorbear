// Gives each browser a random ID, so a ban can apply to it and not to everyone on
// the same Wi-Fi. Page code can't read the cookie, and it's used for nothing else.
const VALID = /(?:^|;\s*)device=([a-f0-9-]{36})(?:;|$)/;

export function onRequestGet({ request }) {
  const id = (request.headers.get("Cookie") || "").match(VALID)?.[1] || crypto.randomUUID();
  return new Response(null, {
    status: 204,
    headers: {
      "Set-Cookie": `device=${id}; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Strict`,
      "Cache-Control": "no-store",
    },
  });
}
