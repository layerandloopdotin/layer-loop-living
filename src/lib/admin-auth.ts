/** Client-side in-memory bearer token for verified admin username/password sessions. */
export type LocalAdminSession = {
  token: string;
  username: string;
};

let currentAdminSession: LocalAdminSession | null = null;
const listeners = new Set<() => void>();

export function setLocalAdminSession(session: LocalAdminSession | null) {
  currentAdminSession = session;
  for (const l of listeners) {
    try {
      l();
    } catch {
      /* ignore listener errors */
    }
  }
}

export function getLocalAdminSession(): LocalAdminSession | null {
  return currentAdminSession;
}

export function clearLocalAdminSession() {
  setLocalAdminSession(null);
}

export function subscribeLocalAdminSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
