import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/Logo/Logo';
import {
  AnvilIcon,
  BackpackIcon,
  CommunityIcon,
  OrgIcon,
  ReticleIcon,
  ScalesIcon,
  ShipIcon,
  StarIcon,
  StorageIcon,
} from '@/components/Icons/Icons';
import styles from './HomePage.module.scss';

export const DISCORD_INVITE = 'https://discord.gg/T8fceZxsze';

interface Section {
  title: string;
  blurb: string;
  Icon: ComponentType<{ size?: number; className?: string }>;
  /** in-app route; absent = roadmap teaser (not a link) */
  to?: string;
  /** external destination (opens a new tab) */
  href?: string;
  badge?: string;
  badgeTitle?: string;
}

/** the 3 × 3 — what Bosun keeps, what it will keep, and where to talk */
const SECTIONS: Section[] = [
  {
    to: '/storage',
    title: 'Storage',
    blurb: 'Everything you hold — ores, refined stock, crafted and looted gear: where it sits, its quality, and what’s on the move.',
    Icon: StorageIcon,
  },
  {
    to: '/crafting',
    title: 'Crafting',
    blurb: 'Every recipe in the game — ingredients, craft times, have vs. need.',
    Icon: AnvilIcon,
  },
  {
    to: '/wishlist',
    title: 'Wishlist',
    blurb: 'Your own crafting quests — pin the builds you want and follow their progress.',
    Icon: StarIcon,
  },
  {
    to: '/fleet',
    title: 'Fleet',
    blurb: 'Your ships and what’s aboard — loadouts built from your own crafted parts or the game library, shareable as a snapshot.',
    Icon: ShipIcon,
  },
  {
    to: '/trade',
    title: 'Trade',
    blurb: 'What your stock is worth, every deal, and the running balance.',
    Icon: ScalesIcon,
  },
  {
    title: 'Character gear',
    blurb: 'FPS loadouts — armor, weapons, undersuit: presets you can restock from your own gear, and what’s equipped where.',
    Icon: BackpackIcon,
    badge: 'roadmap',
    badgeTitle: 'planned — the Fleet twin for your character',
  },
  {
    title: 'Orgs',
    blurb: 'Shared inventory and wishlists for your crew — pooled stock, who holds what, and joint crafting quests.',
    Icon: OrgIcon,
    badge: 'roadmap',
    badgeTitle: 'planned — feasibility done, not scheduled',
  },
  {
    to: '/capture',
    title: 'Capture',
    blurb: 'The Windows companion: hotkey your refinery screens straight into the ledger.',
    Icon: ReticleIcon,
    badge: 'alpha',
    badgeTitle: 'rofl',
  },
  {
    href: DISCORD_INVITE,
    title: 'Community',
    blurb: 'The Discord — release notes, support, feedback, and the odd cargo-loss story.',
    Icon: CommunityIcon,
  },
];

function Card({ to, href, title, blurb, Icon, badge, badgeTitle }: Section) {
  const body = (
    <>
      <hgroup className={styles.cardHeader}>
        <Icon size={38} className={styles.cardIcon} />
        <h2 className={styles.cardTitle}>{title}</h2>
        {badge && (
          <span className={styles.cardBadge} title={badgeTitle}>
            {badge}
          </span>
        )}
      </hgroup>
      <p className={styles.cardBlurb}>{blurb}</p>
      {(to || href) && (
        <span className={styles.cardGo} aria-hidden>
          {href ? '↗' : '→'}
        </span>
      )}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={styles.card}>
        {body}
      </Link>
    );
  }
  if (href) {
    return (
      <a href={href} className={styles.card} target="_blank" rel="noreferrer">
        {body}
      </a>
    );
  }
  return <div className={`${styles.card} ${styles.cardRoadmap}`}>{body}</div>;
}

export function HomePage() {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <Logo size={96} className={styles.mark} />
        <h1 className={styles.title}>Bosun</h1>
        <p className={styles.tagline}>
          Every captain&rsquo;s trusted companion in the &rsquo;verse.
        </p>
        <p className={styles.alphaWarning}>
          <strong>Early development</strong> — expect rough edges,
          shifting features, and the occasional lost cargo. On the
          bright side: by the standards of the game we serve, we have a
          good 14 years before anyone may call that an excuse.
        </p>
      </section>
      <div className={styles.cards}>
        {SECTIONS.map((s) => (
          <Card key={s.title} {...s} />
        ))}
      </div>
      <section className={styles.why}>
        <h2>Why was Bosun created?</h2>
        <p>
          The Star Citizen community has built a wide range of
          excellent specialized tools — mining calculators, loadout
          planners, trade platforms, mission and crafting databases —
          and many of them go the extra mile to be as precise as their
          domain allows. We don&rsquo;t intend to compete with them; in
          their areas of expertise, they&rsquo;re better.
        </p>
        <p>
          Bosun covers the generalist&rsquo;s daily life instead: the
          ordinary loop of hauling, refining, crafting, stashing, and
          trading — all connected, in one place that remembers what you
          have, where it is, and what it&rsquo;s for.
        </p>
        <p>
          Think of it less as another calculator and more as the
          ship&rsquo;s bosun — keeping the books so you can fly.
        </p>
      </section>
    </div>
  );
}
