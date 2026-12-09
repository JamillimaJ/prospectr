import type { JSX } from "solid-js";
import { ServerError } from "~/components/ServerError";

/** The error page at a fixed address, for a CDN or proxy to serve when the app itself cannot answer. */
export default function ServerErrorPage(): JSX.Element {
  return <ServerError />;
}
