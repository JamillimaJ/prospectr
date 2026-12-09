import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CDPSession, Page } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const BACKEND = resolve(here, "../../prospectr-backend");
export const SHOTS = resolve(here, "../var/e2e-shots");

/** Create a brand new Super Admin through the operator command and return the invite path. */
export function bootstrapAdmin(email: string, name: string): string {
  const out = execFileSync(resolve(BACKEND, ".venv/bin/python"), ["-m", "app.cli", "bootstrap-admin", email, name], {
    cwd: BACKEND,
    encoding: "utf8",
  });
  const link = out.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error(`No invite link in CLI output:\n${out}`);
  const url = new URL(link);
  return url.pathname + url.search;
}

/** A software passkey that approves every prompt, the way a fingerprint reader would. */
export async function addPasskeyDevice(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return cdp;
}

function psql(sql: string): void {
  execFileSync("docker", ["exec", "prospectr-dev-postgres-1", "psql", "-U", "prospectr_owner", "-d", "prospectr", "-c", sql]);
}

/**
 * Sign-in attempts are limited to 30 per address per 15 minutes. Every run comes from
 * this machine, so a few runs in a row would lock the suite out of its own stack.
 */
export function resetLoginRateLimit(): void {
  psql("DELETE FROM rate_limits WHERE key IN ('login-ip:127.0.0.1', 'login-ip:::1')");
}

/**
 * Remove the people this suite created, on this run or an earlier one that crashed.
 * Their audit-log entries stay: the log is append-only and names the actor by label.
 */
export function removeTestAccounts(): void {
  const gone = "(SELECT id FROM users WHERE email LIKE 'e2e-%@example.com' OR email LIKE 'e2e-%@prospectr.local')";
  psql(
    [
      `UPDATE invites SET invited_by = NULL WHERE invited_by IN ${gone}`,
      `UPDATE jobs SET created_by = NULL WHERE created_by IN ${gone}`,
      `UPDATE lead_audits SET created_by = NULL WHERE created_by IN ${gone}`,
      `UPDATE inbound_inquiries SET assigned_to = NULL WHERE assigned_to IN ${gone}`,
      `UPDATE suppressions SET created_by = NULL WHERE created_by IN ${gone}`,
      `DELETE FROM users WHERE id IN ${gone}`,
    ].join("; "),
  );
}

/** Make the current session look 11 minutes old, so sensitive actions ask for a fresh confirmation. */
export function ageSessions(email: string): void {
  if (!/^[\w.@+-]+$/.test(email)) throw new Error("Unexpected characters in email");
  psql(`UPDATE sessions SET auth_at = now() - interval '11 minutes' WHERE user_id = (SELECT id FROM users WHERE email = '${email}')`);
}

/** RFC 6238 code for a base32 secret. */
export function totp(secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/[\s=]/g, "").toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0xf;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, "0");
}

/** Fail the test on anything wider than the viewport, naming what sticks out. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const report = await page.evaluate(() => {
    const root = document.documentElement;
    const overflow = root.scrollWidth - root.clientWidth;
    if (overflow <= 1) return "";
    const clipped = (element: Element): boolean => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.overflowX !== "visible" || style.position === "fixed") return true;
      }
      return getComputedStyle(element).position === "fixed";
    };
    const offenders = [...document.querySelectorAll("body *")]
      .filter((element) => element.getBoundingClientRect().right > root.clientWidth + 1 && !clipped(element))
      .slice(0, 4)
      .map((element) => `<${element.tagName.toLowerCase()} class="${element.getAttribute("class") ?? ""}">`);
    return `Page scrolls sideways by ${overflow}px. Sticking out: ${offenders.join(" | ")}`;
  });
  if (report) throw new Error(`${report} at ${page.url()}`);
}
