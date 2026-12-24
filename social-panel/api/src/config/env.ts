import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1)
    .default(
      "postgresql://socialpanel:socialpanel_dev_pass@localhost:5432/social_panel?schema=public",
    ),
  REDIS_HOST: z.string().min(1).default("localhost"),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  JWT_SECRET: z
    .string()
    .min(16, "JWT_SECRET debe tener al menos 16 caracteres")
    .default("dev-secret-change-in-production-at-least-32-chars"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = envSchema.parse(process.env);
  }
  return cachedEnv;
}
