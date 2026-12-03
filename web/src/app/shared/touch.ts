/** True where typing is on an on-screen keyboard, whose Return key is the only way to start a new line. */
export const touchOnly = () => window.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false;
