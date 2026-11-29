import { createContext } from 'react';

/** A block can answer its own buttons (a form saves on Submit). Keys are button kinds; a handler gets the button. */
export const ActionHandlers = createContext({});
/** The popup a page is shown in (drawer or dialog): `close()` shuts it — a form calls it after saving. */
export const PopupContext = createContext({ close: null });
