// Ref for a block that opens under a card, so it never opens behind the bottom bar.
export const reveal = el => el?.scrollIntoView({ block: 'nearest' });
