"use client"
import { createAuthClient } from "better-auth/react"
import { useEffect, useState } from "react"

const getStoredBearerToken = () => {
  if (typeof window === "undefined") return null;
  const rawToken = localStorage.getItem("bearer_token");
  if (!rawToken) return null;
  const token = rawToken.trim();
  return token.length > 0 ? token : null;
};

export const authClient = createAuthClient({
   baseURL: typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_SITE_URL,
  fetchOptions: {
      onSuccess: (ctx) => {
          const authToken = ctx.response.headers.get("set-auth-token")
          if (authToken) {
            const token = authToken.replace(/^Bearer\s+/i, "").trim();
            if (token) {
              localStorage.setItem("bearer_token", token);
            }
          }
      }
  }
});

type SessionData = ReturnType<typeof authClient.useSession>

export function useSession(): SessionData {
   const [session, setSession] = useState<any>(null);
   const [isPending, setIsPending] = useState(true);
   const [error, setError] = useState<any>(null);

   const refetch = () => {
      setIsPending(true);
      setError(null);
      fetchSession();
   };

   const fetchSession = async () => {
      try {
         const token = getStoredBearerToken();
         const res = await authClient.getSession({
            fetchOptions: token
              ? {
                  auth: {
                    type: "Bearer",
                    token,
                  },
                }
              : undefined,
         });
         setSession(res.data);
         setError(null);
      } catch (err) {
         setSession(null);
         setError(err);
      } finally {
         setIsPending(false);
      }
   };

   useEffect(() => {
      fetchSession();
   }, []);

   return { data: session, isPending, error, refetch };
}
