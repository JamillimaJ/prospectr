import { A } from "@solidjs/router";
import { Card, Empty } from "../components/ui";

export default function NotFound() {
  return (
    <Card>
      <Empty
        title="There is no page at this address"
        body="The link may be old, or the page may have moved."
        action={
          <A
            href="/"
            class="inline-flex h-10 items-center rounded-md bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800"
          >
            Back to the dashboard
          </A>
        }
      />
    </Card>
  );
}
