import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

const INPUT = 'field rounded-xl px-4 py-2.5 text-base md:text-sm';
const TEXTAREA = 'field resize-none rounded-xl px-4 py-3 font-handwriting text-xl placeholder:font-sans';

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string | null;
  counter?: string;
  children: (id: string) => ReactNode;
}

function FieldShell({ label, hint, error, counter, children }: FieldShellProps) {
  const id = useId();
  return (
    <label htmlFor={id} className="block">
      {/* Sentence case, like the reference form: these are questions to the
          sender, not metadata about the record. */}
      <span className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium text-ink/80">{label}</span>
        {counter ? <span className="font-mono text-[10px] text-ink-faint">{counter}</span> : null}
      </span>
      {children(id)}
      {error ? (
        <span className="mt-1.5 block text-[11px] text-accent">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs text-ink-soft">{hint}</span>
      ) : null}
    </label>
  );
}

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string | null;
  counter?: string;
}

export function Input({ label, hint, error, counter, ...rest }: InputProps) {
  return (
    <FieldShell label={label} hint={hint} error={error} counter={counter}>
      {(id) => <input id={id} className={INPUT} aria-invalid={Boolean(error)} {...rest} />}
    </FieldShell>
  );
}

interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string | null;
  counter?: string;
}

export function Textarea({ label, hint, error, counter, ...rest }: TextareaProps) {
  return (
    <FieldShell label={label} hint={hint} error={error} counter={counter}>
      {(id) => (
        <textarea id={id} className={TEXTAREA} aria-invalid={Boolean(error)} {...rest} />
      )}
    </FieldShell>
  );
}
