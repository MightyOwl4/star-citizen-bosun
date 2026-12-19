/**
 * "Choose your handle" (066): shown to a signed-in player whose handle
 * was never their own choice — a sign-in that came without a nickname,
 * or an older account whose handle is the provider's (real) name. It
 * stays until answered: either a new handle, or keeping the present
 * one. Until then the public share pages name no owner (00118).
 */
import { useState, type FormEvent } from 'react';
import { useProfile, useSetHandle } from '@/lib/api/profile';
import { HANDLE_ADVICE, HANDLE_MAX, handleProblem } from '@/lib/handle';
import styles from './HandlePrompt.module.scss';

export function HandlePrompt() {
  const { data: profile } = useProfile();
  const setHandle = useSetHandle();
  const [text, setText] = useState('');

  if (!profile || profile.handle_chosen) return null;

  const problem = text.trim() === '' ? null : handleProblem(text);
  const pending = setHandle.isPending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() === '' || problem !== null) return;
    setHandle.mutate(text);
  };

  return (
    <div className={styles.overlay}>
      <form
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="handle-prompt-title"
        onSubmit={submit}
      >
        <strong id="handle-prompt-title" className={styles.title}>
          Choose your handle
        </strong>
        <p className={styles.text}>
          Other players see this name on your share links and in organisations. For now it is{' '}
          <b>{profile.handle}</b>.
        </p>
        <p className={styles.text}>{HANDLE_ADVICE} You can change it any time in Settings.</p>
        <label className={styles.field}>
          <span>Handle</span>
          <input
            className={styles.input}
            type="text"
            autoFocus
            maxLength={HANDLE_MAX}
            placeholder="in-game name or nickname"
            value={text}
            aria-label="handle"
            disabled={pending}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {(problem ?? setHandle.error?.message) && (
          <p className={styles.error}>{problem ?? setHandle.error?.message}</p>
        )}
        <footer className={styles.foot}>
          <button
            type="button"
            className={styles.keep}
            disabled={pending}
            onClick={() => setHandle.mutate(profile.handle)}
          >
            Keep “{profile.handle}”
          </button>
          <button type="submit" className={styles.save} disabled={pending || text.trim() === '' || problem !== null}>
            {pending ? 'Saving…' : 'Save'}
          </button>
        </footer>
      </form>
    </div>
  );
}
