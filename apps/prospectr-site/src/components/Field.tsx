import { Show, splitProps, type JSX } from "solid-js";

interface BaseProps {
  /** Unique id; also the field name used to match server-side errors. */
  id: string;
  label: string;
  /** Marks the label "(optional)" instead of making the input required. */
  optional?: boolean;
  hint?: string;
  error?: string;
}

function describedBy(props: BaseProps): string | undefined {
  const ids = [props.hint ? `${props.id}-hint` : null, props.error ? `${props.id}-error` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

function Label(props: BaseProps): JSX.Element {
  return (
    <label for={props.id} class="field-label">
      {props.label}
      <Show when={props.optional}>
        <span class="font-normal text-ink-600"> (optional)</span>
      </Show>
    </label>
  );
}

function Notes(props: BaseProps): JSX.Element {
  return (
    <>
      <Show when={props.hint}>
        <p id={`${props.id}-hint`} class="field-hint">
          {props.hint}
        </p>
      </Show>
      <Show when={props.error}>
        <p id={`${props.id}-error`} class="field-error">
          {props.error}
        </p>
      </Show>
    </>
  );
}

type TextFieldProps = BaseProps & Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "id">;

export function TextField(allProps: TextFieldProps): JSX.Element {
  const [props, rest] = splitProps(allProps, ["id", "label", "optional", "hint", "error", "class"]);
  return (
    <div class={props.class}>
      <Label {...props} />
      <input
        {...rest}
        id={props.id}
        name={rest.name ?? props.id}
        class="field-input"
        required={!props.optional}
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={describedBy(props)}
      />
      <Notes {...props} />
    </div>
  );
}

type TextAreaProps = BaseProps & Omit<JSX.TextareaHTMLAttributes<HTMLTextAreaElement>, "id">;

export function TextArea(allProps: TextAreaProps): JSX.Element {
  const [props, rest] = splitProps(allProps, ["id", "label", "optional", "hint", "error", "class"]);
  return (
    <div class={props.class}>
      <Label {...props} />
      <textarea
        rows={4}
        {...rest}
        id={props.id}
        name={rest.name ?? props.id}
        class="field-input resize-y"
        required={!props.optional}
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={describedBy(props)}
      />
      <Notes {...props} />
    </div>
  );
}

type SelectProps = BaseProps & Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, "id"> & { children: JSX.Element };

export function SelectField(allProps: SelectProps): JSX.Element {
  const [props, rest] = splitProps(allProps, ["id", "label", "optional", "hint", "error", "class", "children"]);
  return (
    <div class={props.class}>
      <Label {...props} />
      <select
        {...rest}
        id={props.id}
        name={rest.name ?? props.id}
        class="field-input"
        required={!props.optional}
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={describedBy(props)}
      >
        {props.children}
      </select>
      <Notes {...props} />
    </div>
  );
}

interface CheckboxProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  required?: boolean;
  children: JSX.Element;
}

export function Checkbox(props: CheckboxProps): JSX.Element {
  return (
    <div>
      <div class="flex items-start gap-3">
        <input
          id={props.id}
          name={props.id}
          type="checkbox"
          class="size-6 shrink-0 cursor-pointer accent-teal-700"
          checked={props.checked}
          required={props.required}
          aria-invalid={props.error ? "true" : undefined}
          aria-describedby={props.error ? `${props.id}-error` : undefined}
          onChange={(e) => props.onChange(e.currentTarget.checked)}
        />
        <label for={props.id} class="text-sm leading-relaxed text-ink-800">
          {props.children}
        </label>
      </div>
      <Show when={props.error}>
        <p id={`${props.id}-error`} class="field-error">
          {props.error}
        </p>
      </Show>
    </div>
  );
}

/**
 * Honeypot (FR-WEB-033). Bots that fill every input reveal themselves here.
 * Hidden from sight, from assistive technology and from the tab order, and
 * autocomplete is off so a password manager never fills it for a real visitor.
 */
export function Honeypot(props: { value: string; onInput: (value: string) => void; idPrefix: string }): JSX.Element {
  return (
    <div class="hp-field" aria-hidden="true">
      <label for={`${props.idPrefix}-company_website`}>Leave this field empty</label>
      <input
        id={`${props.idPrefix}-company_website`}
        name="company_website"
        type="text"
        tabindex="-1"
        autocomplete="off"
        value={props.value}
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />
    </div>
  );
}

/** Small inline spinner for buttons that are waiting on the network. */
export function Spinner(): JSX.Element {
  return (
    <svg class="spin size-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity="0.3" stroke-width="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    </svg>
  );
}
