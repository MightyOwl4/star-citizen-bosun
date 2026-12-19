/**
 * "…as <handle>" — said wherever a name is about to be shown to other
 * players (a share link, an org's roster), so nobody learns it from
 * the public page (066, audit F-10). Nothing while the row is on its
 * way.
 */
import { Link } from 'react-router';
import { useProfile } from '@/lib/api/profile';

export function HandleNote({ lead }: { lead: string }) {
  const { data: profile } = useProfile();
  if (!profile) return null;
  return (
    <>
      {lead} <b>{profile.handle}</b> — <Link to="/settings/account">change it in Settings</Link>.
    </>
  );
}
