/*
 * First-party events (FR-WEB-016). Nothing is sent unless the visitor's regime and
 * choices allow analytics, and a failed send is dropped silently: measurement must
 * never break a page.
 */

import { publicApi, type EventName, type EventProps } from "./api";
import { getAttribution } from "./attribution";
import { analyticsAllowed, currentVisitorId } from "./consent";

const PROP_MAX = 80;

function clipProps(props: EventProps | undefined): EventProps | undefined {
  if (!props) return undefined;
  const out: EventProps = {};
  for (const key of ["experiment", "variant", "query", "value"] as const) {
    const value = props[key];
    if (value) out[key] = value.slice(0, PROP_MAX);
  }
  return Object.keys(out).length ? out : undefined;
}

export function track(name: EventName, opts: { path?: string; props?: EventProps } = {}): void {
  if (typeof window === "undefined" || !analyticsAllowed()) return;
  const visitorId = currentVisitorId();
  void publicApi
    .sendEvent({
      name,
      // Path only: query strings here can hold an email address or a teaser token.
      path: opts.path ?? window.location.pathname,
      utm: getAttribution(),
      // The id is only ever read, never created, here: it exists because analytics was allowed.
      visitor_id: visitorId && visitorId.length >= 8 && visitorId.length <= 64 ? visitorId : undefined,
      props: clipProps(opts.props),
    })
    .catch(() => undefined);
}
