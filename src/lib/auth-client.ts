import { createAuthClient } from "better-auth/react";
import { usernameClient } from "better-auth/client/plugins";

/**
 * Browser-safe Better Auth client configured with the `username` plugin.
 */
export const authClient = createAuthClient({
  plugins: [usernameClient()],
});
