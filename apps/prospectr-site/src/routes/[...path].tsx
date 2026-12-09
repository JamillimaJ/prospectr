import { useLocation } from "@solidjs/router";
import { Show, type JSX } from "solid-js";
import { ContentPage } from "~/components/ContentPage";
import { NotFound } from "~/components/NotFound";
import { findPage } from "~/content/pages";

/*
 * Catch-all. Any path with no route file of its own lands here. If the path is in
 * the page registry (content/pages.ts) it renders from that entry; otherwise it is
 * a real 404. So a new generic page is one registry entry and no new route file.
 */
export default function RegistryPage(): JSX.Element {
  const location = useLocation();
  const page = () => findPage(location.pathname);
  return (
    <Show when={page()} keyed fallback={<NotFound path={location.pathname} />}>
      {(p) => <ContentPage page={p} />}
    </Show>
  );
}
