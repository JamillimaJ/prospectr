import { createSignal } from "solid-js";
import { api } from "./api";
import type { Me } from "./types";

const [me, setMe] = createSignal<Me | null>(null);
const [ready, setReady] = createSignal(false);

export { me, ready };

/** Ask the server who is signed in. Safe to call any time; never throws. */
export async function loadMe(): Promise<Me | null> {
  try {
    setMe(await api.get<Me>("/auth/me"));
  } catch {
    setMe(null);
  } finally {
    setReady(true);
  }
  return me();
}

export function clearMe(): void {
  setMe(null);
}

export function can(permission: string): boolean {
  return me()?.permissions.includes(permission) ?? false;
}

export async function signOut(): Promise<void> {
  try {
    await api.post("/auth/logout");
  } finally {
    setMe(null);
  }
}
