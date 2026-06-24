import { z } from 'zod';

const ClerkKeySchema = z.string().optional().default('');
const CLERK_KEY_REGEX = /^pk_(test|live)_[a-z0-9]{32,}$/i;

const EnvSchema = z.object({
  VITE_API_URL: z.string().url(),
  VITE_API_TOKEN: z.string().optional(),
  VITE_CLERK_PUBLISHABLE_KEY: ClerkKeySchema,
});

const parsed = EnvSchema.parse(import.meta.env);

export const env = {
  API_URL: parsed.VITE_API_URL,
  API_TOKEN: parsed.VITE_API_TOKEN ?? '',
  CLERK_PUBLISHABLE_KEY: parsed.VITE_CLERK_PUBLISHABLE_KEY,
} as const;

export function isValidClerkPublishableKey(key: string): boolean {
  return CLERK_KEY_REGEX.test(key);
}
