import { createContext } from 'react';

/** The row of tab chips, drawn by each page's title (LargeTitle) right under it; null where a page has no tabs (a holding's details). */
export const TabChipsCtx = createContext(null);
