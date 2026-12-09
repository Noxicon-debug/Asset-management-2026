"use client"
import { createAuthClient } from "better-auth/react"
import { useEffect } from "react"

export const authClient = createAuthClient({
   baseURL: typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_SITE_URL,
});

export function useSession() {
   useEffect(() => {
      localStorage.removeItem("bearer_token");
   }, []);
   return authClient.useSession();
}
