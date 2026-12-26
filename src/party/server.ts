/** Address of the sync server (see server/). Linked parties are hidden in a build without one. */
export const SYNC_SERVER: string | undefined = import.meta.env.VITE_SYNC_URL || undefined
