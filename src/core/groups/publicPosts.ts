import { Client } from 'discord.js';

export type PublicPostKind = 'viewroles' | 'viewmembers';

// How far back to look for a faction's previous post — one fetch, Discord's per-request maximum.
const SCAN_LIMIT = 100;

/**
 * Deletes this faction's earlier posts of the same kind in the channel, leaving `keepMessageId` (the new post).
 * Posts are recognised by their Update button, whose custom id carries the faction id — so this needs no
 * stored state and survives bot restarts. Only the last SCAN_LIMIT messages are checked.
 */
export async function replacePublicPost(client: Client, kind: PublicPostKind, channelId: string, factionId: string, keepMessageId: string): Promise<void> {
    const marker = `"custom_id":"faction_${kind}_update:${factionId}"`;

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
