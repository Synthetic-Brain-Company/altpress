import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";
import { magicLinkClient } from "better-auth/client/plugins";

function create() {
  return createAuthClient({
    baseURL: window.location.origin,
    basePath: "/auth",
    plugins: [magicLinkClient(), passkeyClient()],
  });
}

let client: ReturnType<typeof create> | undefined;

/** One sign-in client per page. It talks to /auth/*, never to another site. */
export function authClient() {
  client ??= create();
  return client;
}
