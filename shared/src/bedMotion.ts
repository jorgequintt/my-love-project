/** Durations shared by the room and both phones (seconds). */
export const BED_ENTRY = { approach: 0.8, sit: 0.55, recline: 1.05, settle: 0.65 };
export const BED_ENTRY_SECONDS = Object.values(BED_ENTRY).reduce((sum, seconds) => sum + seconds, 0);
export const BED_EXIT_SECONDS = 2.7;
export const BED_VARIANT_SECONDS = 1.15;
