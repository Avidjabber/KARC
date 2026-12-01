// The bot's one paging GUI. Every paged view uses these so lists look and behave the same everywhere:
//   • a "-# Page X of Y" line at the bottom of the panel (only when there's more than one page)
//   • a row of grey ◀ ▶ buttons under the panel, disabled at either end (only when there's more than one page)
// "Pick one" lists additionally render each item as a row with its own button (default: blue "Select").

/** Default page size for pick lists — 10 rows × 3 components each stays well inside Discord's 40-component cap. */
export const PICK_PAGE_SIZE = 10;

export type Page<T> = { items: T[]; page: number; totalPages: number };

/** Slices out one page, clamping `page` into range so stale or out-of-range buttons still land somewhere valid. */
export function paginate<T>(items: T[], page: number, pageSize: number): Page<T> {
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const safePage   = Math.min(Math.max(Number.isFinite(page) ? page : 0, 0), totalPages - 1);
    return { items: items.slice(safePage * pageSize, (safePage + 1) * pageSize), page: safePage, totalPages };
}

/** "-# Page X of Y" text display for the bottom of a panel, or null for a single page. */
export function pageIndicator(page: number, totalPages: number): unknown | null {
    return totalPages > 1 ? { type: 10, content: `-# Page ${page + 1} of ${totalPages}` } : null;
}

/** The ◀ ▶ action row, or null for a single page. `idFor(n)` builds the custom id that opens page n. */
export function buildPageNav(page: number, totalPages: number, idFor: (page: number) => string): unknown | null {
    if (totalPages <= 1) return null;
    return {
        type:       1,
        components: [
            { type: 2, style: 2, label: '◀', custom_id: idFor(page - 1), disabled: page === 0 },
            { type: 2, style: 2, label: '▶', custom_id: idFor(page + 1), disabled: page === totalPages - 1 },
        ],
    };
}

/**
 * Wraps one page of already-built panel rows into the standard layout: the container (rows + page indicator)
 * followed by the ◀ ▶ row. Callers append any extra action rows (Done, Cancel, …) after it.
 */
export function buildPagedPanel(rows: unknown[], page: number, totalPages: number, idFor: (page: number) => string): unknown[] {
    const indicator = pageIndicator(page, totalPages);
    const nav       = buildPageNav(page, totalPages, idFor);
    return [
        { type: 17, components: indicator ? [...rows, indicator] : rows },
        ...(nav ? [nav] : []),
    ];
}

export type PickItem = {
    text:      string;
    customId:  string;
    label?:    string;  // default 'Select'
    style?:    number;  // default 1 (blue); 4 for destructive actions like Delete / Remove
    disabled?: boolean;
};

/**
 * A standard "pick one" list: a header text block and divider, then one row per item with its button.
 * `header` is a single markdown block — conventionally "## Title\n-# subtitle".
 */
export function buildPickList(options: {
    header:     string;
    items:      PickItem[];
    page:       number;
    pageId:     (page: number) => string;
    pageSize?:  number;
    emptyText?: string;
}): unknown[] {
    const { items, page, totalPages } = paginate(options.items, options.page, options.pageSize ?? PICK_PAGE_SIZE);

    const rows: unknown[] = [
        { type: 10, content: options.header },
        { type: 14, divider: true },
    ];

    if (items.length === 0) {
        rows.push({ type: 10, content: options.emptyText ?? '*Nothing to show.*' });
    } else {
        for (const item of items) {
            rows.push({
                type:       9,
                components: [{ type: 10, content: item.text }],
                accessory:  { type: 2, style: item.style ?? 1, label: item.label ?? 'Select', custom_id: item.customId, disabled: item.disabled ?? false },
            });
        }
    }

    return buildPagedPanel(rows, page, totalPages, options.pageId);
}
