import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import type { NextRequest } from 'next/server';
import { db } from "@/db";

const explicitAuthSecret = process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET;
const isProductionRuntime = process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build";
const hasStrongSecret = !!explicitAuthSecret && explicitAuthSecret.trim().length >= 32;

if (isProductionRuntime && !hasStrongSecret) {
  throw new Error("Set BETTER_AUTH_SECRET to a random secret of at least 32 characters");
}

const baseURL = process.env.BETTER_AUTH_URL;
if (isProductionRuntime && (!baseURL || new URL(baseURL).protocol !== "https:")) {
  throw new Error("Set BETTER_AUTH_URL to the public HTTPS origin");
}

const authSecret = hasStrongSecret ? explicitAuthSecret : randomBytes(32).toString("hex");

export const auth = betterAuth({
	secret: authSecret,
	baseURL,
	disabledPaths: process.env.APP_ALLOW_SELF_REGISTRATION === "true" ? [] : ["/sign-up/email"],
	database: drizzleAdapter(db, {
		provider: "pg",
	}),
	emailAndPassword: {    
		enabled: true
	},
	plugins: [bearer({ requireSignature: true })]
});

// Session validation helper
export async function getCurrentUser(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user || null;
}
