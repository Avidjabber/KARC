import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { colors } from '../../../core/colors.js';

export const data = new SlashCommandBuilder()
    .setName('help')
    .setDescription('How to set up factions, businesses, ranks, and characters');

type HelpPage = { label: string; title: string; body: string[] };

const PAGES: HelpPage[] = [
    {
        label: 'Overview',
        title: 'Getting Started with KARC',
        body: [
            'KARC tracks the **factions** and **businesses** in your server, the ranks inside them, and which characters hold those ranks — and keeps everyone\'s Discord roles in sync.',
            '**Setup in four steps**\n'
            + '**1. Create a faction or business** — `/faction create` or `/business create`\n'
            + '**2. Create its ranks** — `/faction ranks` or `/business ranks`\n'
            + '**3. Link ranks into promotions** — on each rank\'s page in the same panel\n'
            + '**4. Create characters and add them** — `/character create`, then `/faction assign` or `/business hire`',
            '-# Use the buttons below to walk through each step. **More** covers managing members and other commands.',
        ],
    },
    {
        label: '1 · Create',
        title: 'Step 1 — Create a Faction or Business',
        body: [
            'Run `/faction create` or `/business create` and fill in:\n'
            + '• **Display Name** — how it is shown, e.g. *Lunar Clergy*\n'
            + '• **Code Name** — a short ID unique in this server, using lowercase letters, numbers, and underscores, e.g. `lunar_clergy`',
            'You become its **owner**. KARC also creates a Discord role with its name (or links an existing one with the same name) — every member or employee gets it.',
            'Businesses also have a status — they start **closed**; use `/business open` and `/business close` — and an optional **Services** summary (up to 300 characters) of what they provide, shown on `/business info`.',
            '-# Find code names any time with `/faction list` or `/business list`.',
        ],
    },
    {
        label: '2 · Ranks',
        title: 'Step 2 — Create Ranks',
        body: [
            'Run `/faction ranks` or `/business ranks` (pick which one first if you manage several) and press **Add Rank**:\n'
            + '• **Rank Name** — e.g. *Moon Bishop*\n'
            + '• **Rank** — 1 to 1000, higher is more senior\n'
            + '• **Subname** *(optional)* — a secondary label shown beside the name\n'
            + '• **Color** *(optional)* — a hex code like `#7289da`',
            'KARC creates a matching Discord role, or links an existing one with the same name. On the rank\'s page, toggle its permissions:\n'
            + '• **Can Manage Faction / Business** — full control: ranks, promotions, and every member\n'
            + '• **Can Manage Assignments / Employees** — may assign, promote, demote, and remove members below their own rank',
            '-# Ranks can be managed by the owner, Administrators, and holders of Can Manage Faction / Business. Make sure the KARC bot\'s role sits above the roles it manages.',
        ],
    },
    {
        label: '3 · Promotions',
        title: 'Step 3 — Link Ranks into Promotions',
        body: [
            'Promotions define the path members climb. In the ranks panel, open a rank and press **Promotions**, then **Add** each rank it can be promoted to.',
            'Repeat for each step of the ladder, e.g. *Acolyte → Priest → Moon Bishop*. Then `promote` and `demote` move a character one step along the path — if the path branches, you pick which rank.',
            '-# Post the ladder as a chart with `/faction viewranks` or `/business viewranks`, and everyone holding a rank with `viewmembers`.',
        ],
    },
    {
        label: '4 · Characters',
        title: 'Step 4 — Create Characters and Add Them',
        body: [
            '**Create a character**\nEach member runs `/character create`, sets a **Name** using its **Edit** button, then presses **Done**. **Bio**, **Career**, and **Residence** are optional.',
            '**Add a character to a rank**\nRun `/faction assign @user` or `/business hire @user`, then pick the faction or business, which of their characters, and the rank. They receive the rank\'s Discord role and the faction or business\'s Discord role.',
            'A character holds one rank per faction or business. Assigning a faction character again moves them to the new rank; a business character already employed must be promoted or demoted instead.',
            '-# Needs ownership, Can Manage Faction / Business, or Can Manage Assignments / Employees for ranks below your own.',
        ],
    },
    {
        label: 'More',
        title: 'Managing Members and Other Commands',
        body: [
            '**Move characters along their path** — `/faction promote`, `/faction demote`, `/business promote`, `/business demote`',
            '**Remove characters** — browse a faction or business with `/faction removemembers` or `/business removeemployees`, or start from a person with `/faction remove @user` or `/business fire @user`. The character itself is kept.',
            '**Clean up characters** — `/character purge` *(Administrators only)*\n'
            + 'Lists every character in the server. Press **Delete** beside one, then confirm, to remove it from its factions and businesses and delete it permanently.',
            '**Other commands**\n'
            + '• **Characters** — `/character edit`, `/character list`, `/character info`, `/character delete`\n'
            + '• **Factions** — `/faction info`, `/faction viewmembers`, `/faction transferownership`, `/faction delete`\n'
            + '• **Businesses** — `/business directory` (a live public list of every business, whether it is open, and its services), `/business info`, `/business transferownership`, `/business delete`\n'
            + '• **Admin** — `/admin sync` *(Administrators)* re-links faction, business, career, and residence Discord roles\n'
            + '• **Data** — `/data exportfaction` and `/data exportbusiness` export a faction or business to an Excel file',
            '-# Removing a member or character only drops Discord roles that none of the owner\'s other characters still hold.',
        ],
    },
];

// Discord allows at most 5 buttons per action row
const BUTTONS_PER_ROW = 5;

function buildHelpComponents(page: number): unknown[] {
    const safePage = Math.min(Math.max(page, 0), PAGES.length - 1);
    const current  = PAGES[safePage];

    const buttons = PAGES.map((p, i) => ({
        type:      2,
        style:     i === safePage ? 1 : 2,
        label:     p.label,
        custom_id: `help_page:${i}`,
        disabled:  i === safePage,
    }));
    const rows: unknown[] = [];
    for (let i = 0; i < buttons.length; i += BUTTONS_PER_ROW) {
        rows.push({ type: 1, components: buttons.slice(i, i + BUTTONS_PER_ROW) });
    }

    return [{
        type:         17,
        accent_color: colors.info,
        components: [
            { type: 10, content: `## ${current.title}` },
            { type: 14, divider: true },
            ...current.body.map(content => ({ type: 10, content })),
            { type: 14, divider: true },
            ...rows,
        ],
    }];
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: buildHelpComponents(0),
    } as never);
}

// customId: help_page:<page>
export async function handleHelpPage(interaction: ButtonInteraction): Promise<void> {
    const page = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: buildHelpComponents(page),
    } as never);
}
