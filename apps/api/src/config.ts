import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().default(8787),
  API_HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  REDIS_PASSWORD: z.string().default(''),
  PUBLIC_WEB_ORIGIN: z.string().default('http://localhost:5173'),
  EXTRA_CORS_ORIGINS: z.string().default('tauri://localhost,http://tauri.localhost,https://tauri.localhost'),
  INTERNAL_SECRET: z.string().min(16),
  ADMIN_EMAILS: z.string().default(''),
  LITELLM_URL: z.string().default('http://127.0.0.1:4000'),
  LITELLM_MASTER_KEY: z.string().min(1),
  PUBLIC_GATEWAY_URL: z.string().default('http://localhost:4000/v1'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().max(90).default(30),
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(10),
  TRUST_PROXY: z.string().default(''),
  TRUST_CLOUDFLARE_HEADERS: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  SECURITY_RATE_LIMIT_SCALE: z.coerce.number().positive().max(10000).default(1),
  DISABLE_AUTO_BAN: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_LOOPBACK_ORIGINS: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_PRIVATE_UPSTREAM_URLS: z.string().optional(),
  MAX_ACTIVE_SESSIONS_PER_USER: z.coerce.number().int().min(1).max(100).default(10),
  DB_POOL_MAX: z.coerce.number().int().min(5).max(100).default(30),
  ARGON2_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(8),
  OTP_DAILY_IP_LIMIT: z.coerce.number().int().min(1).max(1000).default(20),
  JOBS_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  LOG_LEVEL: z.string().default('info'),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  EMAIL_FROM: z.string().default(''),
  REQUIRE_EMAIL_VERIFICATION: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
});

export type TrustProxySetting = boolean | string | string[] | ((address: string, hop: number) => boolean);

export type Config = Omit<z.infer<typeof schema>, 'ALLOW_PRIVATE_UPSTREAM_URLS'> & {
  corsOrigins: string[];
  adminEmails: Set<string>;
  trustProxy: TrustProxySetting;
  trustProxyRaw: string;
  allowPrivateUpstreamUrls: boolean;
};

const WEAK_SECRET_FRAGMENTS = [
  'change-me',
  'replace-with',
  'sk-cozy-dev',
  'cozy_dev_password',
  'test-internal-secret',
  'smoke-',
  'dev-',
  'unused',
  'mock-',
];

export function parseTrustProxy(
  raw: string,
  nodeEnv: Config['NODE_ENV'],
): {
  raw: string;
  value: TrustProxySetting;
} {
  const effective = raw.trim() || (nodeEnv === 'production' ? 'loopback,uniquelocal' : 'loopback');
  const lower = effective.toLowerCase();
  if (lower === 'false' || lower === '0' || lower === 'off' || lower === 'none') {
    return { raw: 'false', value: false };
  }
  // Never honor unbounded `true`; cap to safe loopback+uniquelocal if someone explicitly writes "true".
  if (lower === 'true') {
    return { raw: 'loopback,uniquelocal', value: ['loopback', 'uniquelocal'] };
  }
  if (/^\d+$/.test(effective)) {
    const hops = Math.min(10, Math.max(1, Number.parseInt(effective, 10)));
    return { raw: String(hops), value: (_addr: string, hop: number) => hop < hops };
  }
  const parts = effective
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return { raw: 'loopback', value: 'loopback' };
  return { raw: parts.join(','), value: parts.length === 1 ? parts[0]! : parts };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const fileEnv: Record<string, string> = {};
  for (const envCandidate of [
    path.resolve(process.cwd(), '../../.env'),
    path.resolve(process.cwd(), '../.env'),
    path.resolve(process.cwd(), '.env'),
  ]) {
    if (fs.existsSync(envCandidate)) {
      try {
        const content = fs.readFileSync(envCandidate, 'utf8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx > 0) {
            const key = trimmed.slice(0, eqIdx).trim();
            let val = trimmed.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            fileEnv[key] = val;
          }
        }
      } catch {
        /* ignore */
      }
      break;
    }
  }

  // File values provide base defaults; passed explicit env takes precedence
  const mergedEnv: Record<string, string | undefined> = { ...fileEnv, ...env };

  // In test mode, always use TEST_DATABASE_URL if available and not overridden
  if (mergedEnv.NODE_ENV === 'test' && mergedEnv.TEST_DATABASE_URL && !env.DATABASE_URL) {
    mergedEnv.DATABASE_URL = mergedEnv.TEST_DATABASE_URL;
  }

  const parsed = schema.parse(mergedEnv);
  if (parsed.NODE_ENV === 'production') {
    const internalLower = parsed.INTERNAL_SECRET.toLowerCase();
    if (
      parsed.INTERNAL_SECRET.length < 32 ||
      WEAK_SECRET_FRAGMENTS.some((frag) => internalLower.includes(frag))
    ) {
      throw new Error(
        'INTERNAL_SECRET must be at least 32 characters and not a placeholder secret in production',
      );
    }
    const masterLower = parsed.LITELLM_MASTER_KEY.toLowerCase();
    if (
      parsed.LITELLM_MASTER_KEY.length < 16 ||
      WEAK_SECRET_FRAGMENTS.some((frag) => masterLower.includes(frag))
    ) {
      throw new Error(
        'LITELLM_MASTER_KEY must be at least 16 characters and not a placeholder secret in production',
      );
    }
  }
  const trustProxyParsed = parseTrustProxy(parsed.TRUST_PROXY, parsed.NODE_ENV);
  const allowPrivateUpstreamUrls =
    parsed.ALLOW_PRIVATE_UPSTREAM_URLS !== undefined
      ? parsed.ALLOW_PRIVATE_UPSTREAM_URLS === 'true'
      : parsed.NODE_ENV !== 'production';
  const { ALLOW_PRIVATE_UPSTREAM_URLS: _ignored, ...rest } = parsed;
  void _ignored;
  return {
    ...rest,
    trustProxy: trustProxyParsed.value,
    trustProxyRaw: trustProxyParsed.raw,
    allowPrivateUpstreamUrls,
    corsOrigins: [parsed.PUBLIC_WEB_ORIGIN, ...parsed.EXTRA_CORS_ORIGINS.split(',')]
      .map((s) => s.trim())
      .filter(Boolean),
    adminEmails: new Set(
      parsed.ADMIN_EMAILS.split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  };
}
