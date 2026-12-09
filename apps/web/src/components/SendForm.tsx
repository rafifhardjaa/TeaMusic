import { useRef, useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { PaperPlaneTilt } from '@phosphor-icons/react';
import { useMessagesStore } from '../store/messages';
import { MESSAGE_MAX, RECIPIENT_MAX, useComposer } from '../store/composer';
import { useAudioStore } from '../store/audio';
import { pushHistory } from '../lib/history';
import type { Message } from '../lib/types';
import { TrackPicker } from './TrackPicker';
import type { TrackPickerHandle } from './TrackPicker';
import { MoodGrid, ZodiacRail } from './Pickers';
import { Input, Textarea } from './ui/Field';

interface Props {
  onSent: (message: Message) => void;
}

interface Errors {
  recipient?: string;
  message?: string;
  track?: string;
  form?: string;
}

export function SendForm({ onSent }: Props) {
  const send = useMessagesStore((state) => state.send);
  const draft = useComposer();
  const stopAudio = useAudioStore((state) => state.stop);

  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const trackPicker = useRef<TrackPickerHandle>(null);

  // Stop any playing audio when SendForm unmounts (e.g. navigating away)
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  function validate(): Errors {
    const next: Errors = {};
    if (!draft.recipient.trim()) next.recipient = 'Required';
    if (!draft.message.trim()) next.message = 'Required';
    if (!draft.track) next.track = 'Pick a track first';
    return next;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const track = draft.track;
    if (!track) return;

    setSubmitting(true);
    try {
      const created = await send({
        recipient: draft.recipient.trim(),
        message: draft.message.trim(),
        trackId: track.id,
        trackName: track.name,
        artistName: track.artist,
        coverUrl: track.coverUrl,
        previewUrl: track.previewUrl,
        zodiac: draft.zodiac,
        mood: draft.mood,
      });

      // Stop preview audio before resetting form state
      stopAudio();
      draft.reset();
      // The picker keeps its own query and results, so it has to be told the
      // draft is gone; otherwise the sent track's search list stays on screen.
      trackPicker.current?.reset();
      // Local-only: the row is already persisted when this resolves, so the
      // copyable link the user gets later cannot point at a missing record.
      pushHistory({
        id: created.id,
        recipient: created.recipient,
        timestamp: Date.parse(created.createdAt),
        track_name: created.trackName,
      });
      onSent(created);
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : 'Could not send the message' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <Input
        label="Who is this for?"
        value={draft.recipient}
        maxLength={RECIPIENT_MAX}
        onChange={(event) => draft.setRecipient(event.target.value)}
        placeholder="Their name"
        error={errors.recipient}
        autoComplete="off"
      />

      <Textarea
        label="Your confession"
        value={draft.message}
        rows={3}
        maxLength={MESSAGE_MAX}
        onChange={(event) => draft.setMessage(event.target.value)}
        placeholder="Say the thing you keep not saying"
        error={errors.message}
        counter={`${draft.message.length}/${MESSAGE_MAX}`}
      />

      <div>
        <span className="mb-2 block text-xs font-medium text-ink/80">Choose a song</span>
        <TrackPicker ref={trackPicker} selected={draft.track} onSelect={draft.setTrack} />
        {errors.track ? <span className="mt-1.5 block text-[11px] text-accent">{errors.track}</span> : null}
      </div>

      <ZodiacRail />
      <MoodGrid />

      {errors.form ? <p className="text-[11px] text-accent">{errors.form}</p> : null}

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-crimson py-3.5 font-mono text-xs font-semibold tracking-[0.18em] text-[#FFF9F6] uppercase shadow-[0_10px_28px_rgba(178,34,60,0.32)] transition-all hover:bg-crimson-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        <PaperPlaneTilt size={16} weight="light" />
        {submitting ? 'Sending' : 'Send whisper'}
      </button>

      <p className="flex items-start gap-2 text-xs text-ink-soft">
        <PaperPlaneTilt size={14} weight="light" className="mt-0.5 shrink-0" />
        <span>
          No sender is stored. The name you type is all the recipient sees, and whispers appear publicly
          in Latest Whispers.
        </span>
      </p>
    </form>
  );
}
