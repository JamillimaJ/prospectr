import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";

/** A copy of a signal that settles only after the source has been quiet for a moment. */
export function debounced(source: Accessor<string>, onSettle?: () => void, ms = 300): Accessor<string> {
  const [value, setValue] = createSignal(source().trim());
  createEffect(() => {
    const next = source().trim();
    const timer = setTimeout(() => {
      if (next !== value()) {
        setValue(next);
        onSettle?.();
      }
    }, ms);
    onCleanup(() => clearTimeout(timer));
  });
  return value;
}
