/** What the Link Larajobs button shows after a failed start. */
export type LinkLarajobsState = { error: string | null };

/** The Link Larajobs Server Action, as the button calls it. */
export type LinkLarajobsAction = (
  previous: LinkLarajobsState,
) => Promise<LinkLarajobsState>;
