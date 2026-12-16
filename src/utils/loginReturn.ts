/**
 * Remembers where the user was when they were sent to log in, so the login
 * flow (Otp → maybe CreateProfile) can put them back there instead of Home.
 *
 * Web: kept in sessionStorage (this tab only) so it survives a page refresh
 * during login. Falls back to memory if storage is unavailable.
 */

type SavedRoute = { name: string; params?: object; state?: any };
type Saved = { routes: SavedRoute[]; at: number };

/** Ignore a saved spot this old (user abandoned login and came back later). */
const MAX_AGE_MS = 15 * 60 * 1000;
const STORAGE_KEY = 'aptly_login_return';

let memory: Saved | null = null;

function read(): Saved | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return memory;
}

function write(value: Saved | null) {
  memory = value;
  try {
    if (value) globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(value));
    else globalThis.sessionStorage?.removeItem(STORAGE_KEY);
  } catch {}
}

/** Drop navigator keys so the saved state can be passed to reset() later. */
function stripKeys(state: any): any {
  if (!state?.routes) return undefined;
  return {
    index: state.index,
    routes: state.routes.map((r: any) => ({
      name: r.name,
      params: stripParams(r.params),
      ...(r.state ? { state: stripKeys(r.state) } : {}),
    })),
  };
}

/** Params must survive JSON (sessionStorage); drop anything that doesn't. */
function stripParams(params: any) {
  if (!params) return undefined;
  try {
    return JSON.parse(JSON.stringify(params));
  } catch {
    return undefined;
  }
}

const LOGIN_SCREENS = ['PhoneNumber', 'Otp', 'CreateProfile'];

/**
 * Save the root stack's current screens. Pass any `navigation` object; we walk
 * up to the root navigator (e.g. from a tab screen).
 */
export function saveLoginReturn(navigation: any): void {
  let nav = navigation;
  while (nav?.getParent?.()) nav = nav.getParent();
  const root = stripKeys(nav?.getState?.());
  const routes: SavedRoute[] = (root?.routes ?? []).filter(
    (r: SavedRoute) => !LOGIN_SCREENS.includes(r.name),
  );
  write(routes.length ? { routes, at: Date.now() } : null);
}

export function clearLoginReturn(): void {
  write(null);
}

/**
 * Routes to reset to after login. Always starts with Main so Back from the
 * restored screen (e.g. a clinic opened from a link) lands on Home.
 */
export function consumeLoginReturn(): { index: number; routes: SavedRoute[] } {
  const saved = read();
  const fresh = saved && Date.now() - saved.at < MAX_AGE_MS ? saved.routes : [];
  write(null);
  const routes = fresh[0]?.name === 'Main' ? fresh : [{ name: 'Main' }, ...fresh];
  return { index: routes.length - 1, routes };
}
