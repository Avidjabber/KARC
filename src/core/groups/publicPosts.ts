import { Client } from 'discord.js';
import { GroupKind } from './adapter.js';

export type PublicView = 'ranks' | 'members';

// How far back to look for a previous post — one fetch, Discord's per-request maximum.
const SCAN_LIMIT = 100;

/** The custom id of a faction's or business's public view's Update button — also how the post is recognised later. */
export function updateButtonId(kind: GroupKind, view: PublicView, groupId: string): string {
    return `pv_upd:${kind}:${view}:${groupId}`;
}

/** Deletes this faction's or business's earlier posts of the same view in the channel, leaving `keepMessageId` (the new post). */
export async function replacePublicPost(client: Client, kind: GroupKind, view: PublicView, channelId: string, groupId: string, keepMessageId: string): Promise<void> {
    await replacePostsWithButton(client, channelId, updateButtonId(kind, view, groupId), keepMessageId, true);
}

/**
 * Deletes the bot's earlier posts in the channel whose Update button id is `buttonId` — exactly, or as a prefix
 * when `exact` is false (for ids that also carry a page number) — leaving `keepMessageId` (the new post).
 * Posts are recognised by that button alone, so this needs no stored state and survives bot restarts.
 * Only the last SCAN_LIMIT messages are checked.
 */
export async function replacePostsWithButton(client: Client, channelId: string, buttonId: string, keepMessageId: string, exact: boolean): Promise<void> {
    const marker = `"custom_id":"${buttonId}${exact ? '"' : ''}`;

    try {
        const ch = await client.channels.fetch(channelId);
        if (!ch?.isTextBased()) return;

        const recent = await ch.messages.fetch({ limit: SCAN_LIMIT });
        const stale  = recent.filter(msg =>
            msg.id !== keepMessageId
            && msg.author.id === client.user!.id
            // Buttons can sit at any depth (inside a container or a top-level row), so match on the serialized tree.
            && JSON.stringify(msg.components.map(c => c.toJSON())).includes(marker),
        );

        for (const msg of stale.values()) await msg.delete().catch(() => null);
    } catch { /* no access to history or channel gone — leave old posts alone */ }
}
