import { z } from 'zod';

const EnvSchema = z.object({
  VITE_API_URL: z.string().url(),
  VITE_CLERK_PUBLISHABLE_KEY: z.string().min(1),
});

const parsed = EnvSchema.parse(import.meta.env);

export const env = {
  API_URL: parsed.VITE_API_URL,
  CLERK_PUBLISHABLE_KEY: parsed.VITE_CLERK_PUBLISHABLE_KEY,
} as const;
