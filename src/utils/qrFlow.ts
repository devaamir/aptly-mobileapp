/**
 * QR / clinic-link flow (app.aptly.care/c/<clinicId>).
 *
 * A visitor who opened the web app from a clinic link stays in that clinic's
 * booking flow until they book: the clinic page hides its in-app Back / Home
 * navigation, and goBackOrHome() falls back to the clinic instead of Home.
 * The browser's own Back button is NOT blocked.
 *
 * Kept in sessionStorage (this tab only), so a fresh visit is a normal visit.
 */

const STORAGE_KEY = 'aptly_qr_flow';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QrFlow = { clinicId: string; startedAt: number };

let memory: QrFlow | null = null;
const listeners = new Set<() => void>();

export function getQrFlow(): QrFlow | null {
  try {
    const storage = globalThis.sessionStorage;
    if (!storage) return memory;
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return memory;
  }
}

function setQrFlow(value: QrFlow | null) {
  memory = value;
  try {
    if (value) globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(value));
    else globalThis.sessionStorage?.removeItem(STORAGE_KEY);
  } catch {}
  listeners.forEach(l => l());
}

/** Clinic id from a /c/<uuid> path, or null. */
export function clinicIdFromPath(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length !== 2 || parts[0] !== 'c' || !UUID.test(parts[1])) return null;
  return parts[1];
}

/**
 * Call once on app start (web). A /c/<id> landing starts (or replaces) the flow.
 */
export function initQrFlowFromLocation(): void {
  const pathname = globalThis.location?.pathname;
  if (!pathname) return;
  const clinicId = clinicIdFromPath(pathname);
  if (clinicId) {
    setQrFlow({ clinicId, startedAt: Date.now() });
    return;
  }
  // Any other entry point is a normal visit. Only a refresh inside the booking
  // flow (doctor page / booking page / short booking link) keeps the flag.
  const first = pathname.split('/').filter(Boolean)[0] ?? '';
  if (!FLOW_PATHS.includes(first)) clearQrFlow();
}

/** First path segments that belong to the clinic booking flow. */
const FLOW_PATHS = ['DoctorDetail', 'BookAppointment', 'b'];

/** Booking done: the normal app is allowed again. */
export function clearQrFlow(): void {
  if (getQrFlow()) setQrFlow(null);
}

/** True when this clinic page is the locked QR landing. */
export function isQrFlowClinic(clinicId?: string): boolean {
  const flow = getQrFlow();
  return !!flow && !!clinicId && flow.clinicId === clinicId;
}

export function subscribeQrFlow(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
