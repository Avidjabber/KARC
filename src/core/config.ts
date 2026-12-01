// Bot-wide settings, read from .env. Each falls back to a default when unset or invalid.

function intFromEnv(name: string, fallback: number): number {
    const parsed = parseInt(process.env[name] ?? '', 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Max characters a member may own, per server. */
export const MAX_CHARACTERS_PER_USER = intFromEnv('MAX_CHARACTERS_PER_USER', 5);
