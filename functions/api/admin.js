// The owner's page. The matchmaker checks the password.
export function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "POST") return new Response(null, { status: 405 });
  return env.LOBBY.get(env.LOBBY.idFromName("main")).fetch(request);
}
