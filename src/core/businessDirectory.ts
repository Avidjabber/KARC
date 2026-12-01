import { Client, MessageFlags } from 'discord.js';
import { db } from '../db/index.js';
import { buildPagedPanel, paginate } from './pagination.js';

// The business directory — a public post listing every business in a server, whether it's open, and what it
// offers (open businesses first). Posts are recorded in BusinessDirectoryPost so that anything changing what it
// shows (open/close, edits, new or deleted businesses) can redraw every directory in the server; its Update
// button redraws it on demand too.

// Text is the constraint (Discord's 4000-char cap per message): 6 entries × ENTRY_MAX_LENGTH plus the header.
// Each entry fits a full 300-character services summary alongside a long name and code name.
const PAGE_SIZE        = 6;
const ENTRY_MAX_LENGTH = 600;

export const DIRECTORY_UPDATE_ID = 'business_dir_update';

function statusLabel(isOpen: boolean): string {
    return isOpen ? '🟢 Open' : '🔴 Closed';
}

export async function buildDirectoryComponents(guildId: string, page: number): Promise<unknown[]> {
    const businesses = await db.business.findMany({
        where:   { guildId },
        select:  { name: true, codeName: true, isOpen: true, services: true },
        orderBy: [{ isOpen: 'desc' }, { name: 'asc' }],
    });
    const { items, page: safePage, totalPages } = paginate(businesses, page, PAGE_SIZE);
    const openCount = businesses.filter(b => b.isOpen).length;

    const rows: unknown[] = [
        { type: 10, content: `## Business Directory\n-# ${businesses.length} ${businesses.length === 1 ? 'business' : 'businesses'} · ${openCount} open · Updated <t:${Math.floor(Date.now() / 1000)}:R>` },
        { type: 14, divider: true },
    ];

    if (businesses.length === 0) {
        rows.push({ type: 10, content: '*No businesses in this server yet.*' });
    } else {
        items.forEach((b, i) => {
            if (i > 0) rows.push({ type: 14, divider: false });
            rows.push({ type: 10, content: `### ${b.name} — ${statusLabel(b.isOpen)}\n-# ${b.codeName}\n${b.services ?? '*No services listed.*'}`.slice(0, ENTRY_MAX_LENGTH) });
        });
    }

    return [
        ...buildPagedPanel(rows, safePage, totalPages, p => `business_dir_page:${p}`),
        { type: 1, components: [{ type: 2, style: 1, label: 'Update', custom_id: `${DIRECTORY_UPDATE_ID}:${safePage}` }] },
    ];
}

// Discord error codes meaning the post is gone for good (or out of reach), so its record can be dropped.
const GONE_CODES = new Set([10003 /* Unknown Channel */, 10008 /* Unknown Message */, 50001 /* Missing Access */]);

/**
 * Redraws every recorded directory post in the server, each on the page it was showing, and forgets posts that
 * no longer exist. Best-effort — never throws, so callers can fire it after replying without awaiting.
 */
export async function refreshBusinessDirectories(client: Client, guildId: string): Promise<void> {
    try {
        const posts = await db.businessDirectoryPost.findMany({ where: { guildId } });

        for (const post of posts) {
            try {
                const channel = await client.channels.fetch(post.channelId);
                if (!channel?.isTextBased()) throw Object.assign(new Error('not a text channel'), { code: 10003 });

                const message = await channel.messages.fetch(post.messageId);
                const pageId  = JSON.stringify(message.components.map(c => c.toJSON())).match(new RegExp(`"${DIRECTORY_UPDATE_ID}:(\\d+)"`));

                await message.edit({
                    flags:      MessageFlags.IsComponentsV2,
                    components: await buildDirectoryComponents(guildId, pageId ? parseInt(pageId[1], 10) : 0),
                } as never);
            } catch (err) {
                if (GONE_CODES.has((err as { code?: number }).code ?? 0)) {
                    await db.businessDirectoryPost.delete({ where: { id: post.id } }).catch(() => null);
                } else {
                    console.error('[refreshBusinessDirectories] Failed to redraw a directory post:', err);
                }
            }
        }
    } catch (err) {
        console.error('[refreshBusinessDirectories]', err);
    }
}
