// Hands the browser's live connection to the matchmaker.
export async function onRequestGet({ request, env }) {
  if (request.headers.get("Upgrade") !== "websocket") {
    return new Response("Expected a WebSocket", { status: 426 });
  }
  // Only pages on this site may connect.
  let origin;
  try { origin = new URL(request.headers.get("Origin")).host; } catch {}
  if (origin !== new URL(request.url).host) return new Response("Forbidden", { status: 403 });

  return env.LOBBY.get(env.LOBBY.idFromName("main")).fetch(request);
}
