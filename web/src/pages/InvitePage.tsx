/**
 * The invitation page (022, 00070): /i/<code>. Logged out, it shows
 * ONLY the static gate — never the org's name, description or links —
 * so invite URLs are useless as anonymous billboards (moderation
 * posture, spec §Invites). Logged in, the SECDEF preview serves the
 * org's shop window and the join button redeems the code.
 *
 * ?preview — the owner's dry run: skips the already-a-member
 * short-circuit and inerts the join button, so what an invitee will
 * see can be checked without redeeming anything (reads never count
 * against uses anyway — only the join RPC does).
 */
import { useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Logo } from '@/components/Logo/Logo';
import { OrgIcon } from '@/components/Icons/Icons';
import { ProviderButtons } from '@/components/ProviderButton/ProviderButton';
import { useAuth } from '@/lib/auth';
import { HandleNote } from '@/components/HandleNote/HandleNote';
import { useInvitePreview, useJoinOrg } from '@/lib/api/orgs';
import styles from './InvitePage.module.scss';

export function InvitePage() {
  const params = useParams();
  const [search] = useSearchParams();
  const code = params.code ?? null;
  const previewMode = search.has('preview');
  const { session, loading } = useAuth();

  // gated pages are not content — same honest signal as SignInGate
  useEffect(() => {
    if (session) return;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [session]);

  if (loading) return null;
  if (!session) {
    return (
      <div className={styles.gate}>
        <Logo size={72} className={styles.mark} />
        <h2 className={styles.title}>An invitation awaits</h2>
        <p className={styles.blurb}>
          You received an invitation to join an organisation on Bosun.
          Please log in to see the full details.
        </p>
        <div className={styles.buttons}>
          <ProviderButtons />
        </div>
      </div>
    );
  }
  return <Preview code={code} previewMode={previewMode} />;
}

function Preview({ code, previewMode }: { code: string | null; previewMode: boolean }) {
  const navigate = useNavigate();
  const { data: preview, isPending } = useInvitePreview(code);
  const join = useJoinOrg();

  if (isPending || !preview) return null;
  if (!preview.valid) {
    return (
      <div className={styles.gate}>
        <OrgIcon size={48} className={styles.mark} />
        <h2 className={styles.title}>This invitation is no longer valid</h2>
        <p className={styles.blurb}>
          The code may have expired, been revoked, or used up. Ask the org
          for a fresh link.
        </p>
      </div>
    );
  }
  if (preview.already_member && !previewMode) {
    return (
      <div className={styles.gate}>
        <OrgIcon size={48} className={styles.mark} />
        <h2 className={styles.title}>{preview.name}</h2>
        <p className={styles.blurb}>
          You are already a member.{' '}
          <Link to={`/orgs/${preview.org_id}`}>Open the org.</Link>
        </p>
      </div>
    );
  }
  return (
    <div className={styles.gate}>
      {previewMode && (
        <p className={styles.previewNote}>
          preview — this is what an invitee sees; nothing here counts
          against the code's uses
        </p>
      )}
      <OrgIcon size={48} className={styles.mark} />
      <h2 className={styles.title}>{preview.name}</h2>
      <p className={styles.meta}>
        {preview.member_count} member{preview.member_count === 1 ? '' : 's'}
      </p>
      {preview.description != null && preview.description !== '' && (
        <p className={styles.description}>{preview.description}</p>
      )}
      {(preview.discord_url != null || preview.rsi_url != null) && (
        <p className={styles.links}>
          {preview.discord_url != null && (
            <a href={preview.discord_url} target="_blank" rel="noopener noreferrer">Discord</a>
          )}
          {preview.rsi_url != null && (
            <a href={preview.rsi_url} target="_blank" rel="noopener noreferrer">RSI org page</a>
          )}
        </p>
      )}
      <p className={styles.blurb}>
        You've been invited to join. Joining shares nothing by itself — your
        stock stays yours; only a lens you later attach exposes anything.{' '}
        <HandleNote lead="The other members will see you as" />
      </p>
      {join.isError && <p className={styles.error}>{join.error.message}</p>}
      <button
        type="button"
        className={styles.joinBtn}
        disabled={previewMode || join.isPending}
        title={previewMode ? 'inert in preview — invitees get the live button' : undefined}
        onClick={() =>
          join.mutate(code!, {
            onSuccess: () => void navigate(`/orgs/${preview.org_id}`),
          })
        }
      >
        join {preview.name}
      </button>
    </div>
  );
}
