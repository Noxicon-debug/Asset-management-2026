import { createHash } from "crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { NextRequest } from 'next/server';
import { db } from "@/db";

const explicitAuthSecret = process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET;
const fallbackSecretSource = [
  process.env.APP_ENCRYPTION_KEY,
  process.env.DATABASE_URL,
  process.env.INSTANCE_ID,
  process.env.HOSTNAME,
]
  .filter((value): value is string => !!value)
  .join('|');
const derivedFallbackSecret = fallbackSecretSource
  ? createHash('sha256').update(fallbackSecretSource).digest('hex')
  : 'dev-insecure-secret-change-me';
const AUTH_SECRET = explicitAuthSecret || derivedFallbackSecret;

if (process.env.NODE_ENV === "production" && !explicitAuthSecret) {
  console.warn(
    'BETTER_AUTH_SECRET is not set; using a derived fallback secret. Set BETTER_AUTH_SECRET for stronger session isolation.'
  );
}

export const auth = betterAuth({
	secret: AUTH_SECRET,
	database: drizzleAdapter(db, {
		provider: "pg",
	}),
	emailAndPassword: {    
		enabled: true
	},
	plugins: [bearer()]
});

// Session validation helper
export async function getCurrentUser(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user || null;
}
