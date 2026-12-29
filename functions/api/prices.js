// Prices come from the matchmaker, which keeps one shared copy for all visitors.
export async function onRequestGet({ request, env, waitUntil }) {
  const cache = caches.default;
  const key = new Request(new URL("/api/prices", request.url));
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await env.LOBBY.get(env.LOBBY.idFromName("main")).fetch("https://lobby/prices");
  if (res.ok) waitUntil(cache.put(key, res.clone()));
  return res;
}
