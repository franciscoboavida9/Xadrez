import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Color } from '@chess-review/core';
import { playerPath } from '../library/games';
import { useProfile } from '../library/profiles';
import { useOwnPlayer } from '../library/sites';
import pawn from './pieces/bP.svg';

/** Both sites use a few codes of their own next to the ISO ones. */
const SPECIAL_FLAGS: Record<string, { file: string; name: string }> = {
  XE: { file: 'gb-eng', name: 'England' },
  XS: { file: 'gb-sct', name: 'Scotland' },
  XW: { file: 'gb-wls', name: 'Wales' },
  XK: { file: 'xk', name: 'Kosovo' },
  XC: { file: 'es-ct', name: 'Catalonia' },
  XG: { file: 'es-ga', name: 'Galicia' },
  XB: { file: 'es-pv', name: 'Basque Country' },
  'GB-ENG': { file: 'gb-eng', name: 'England' },
  'GB-SCT': { file: 'gb-sct', name: 'Scotland' },
  'GB-WLS': { file: 'gb-wls', name: 'Wales' },
  'GB-NIR': { file: 'gb-nir', name: 'Northern Ireland' },
  'ES-CT': { file: 'es-ct', name: 'Catalonia' },
  'ES-GA': { file: 'es-ga', name: 'Galicia' },
  'ES-PV': { file: 'es-pv', name: 'Basque Country' },
};
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

export function Flag({ country, width = 24 }: { country: string | null; width?: number }) {
  const special = country ? SPECIAL_FLAGS[country] : undefined;
  if (!country || (!special && !/^[A-Z]{2}$/.test(country))) return null;
  // Other X codes, such as XX for "International", have no flag.
  if (!special && country.startsWith('X')) return null;
  const name = special?.name ?? regionNames.of(country) ?? country;
  return (
    <img
      src={`/flags/${special?.file ?? country.toLowerCase()}.svg`}
      alt={name}
      title={name}
      width={width}
      height={width * 0.75}
      style={{ borderRadius: 3, flexShrink: 0 }}
    />
  );
}

/** The player's chess.com picture, or a grey pawn for players without one. */
export function Avatar({ url, size = 44 }: { url: string | null; size?: number | string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const found = url !== null && broken !== url;
  return (
    <img
      src={found ? url : pawn}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => found && setBroken(url)}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        boxSizing: 'border-box',
        objectFit: 'cover',
        borderRadius: 'var(--radius)',
        ...(!found && {
          padding: 3,
          background: '#e7e6e4',
          filter: 'contrast(0.45) brightness(1.2)',
        }),
      }}
    />
  );
}

function formatClock(seconds: number): string {
  // Tenths matter only when time is short.
  if (seconds < 20) return `0:${seconds.toFixed(1).padStart(4, '0')}`;
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const tail = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
}

function Clock({ seconds, color, active }: { seconds: number; color: Color; active: boolean }) {
  const low = seconds < 20;
  const white = color === 'white';
  const accent = white ? 'var(--accent)' : 'var(--accent-light)';
  return (
    <div
      data-testid={`clock-${color}`}
      data-active={active}
      data-low={low}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        minWidth: 116,
        padding: '6px 12px',
        borderRadius: 'var(--radius)',
        background: white ? '#fff' : 'var(--surface)',
        color: low ? (white ? '#c81e2b' : '#ff7a7f') : white ? 'var(--surface)' : '#fff',
        opacity: active ? 1 : 0.55,
        fontSize: 22,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
        transition: 'opacity 150ms',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 9,
          height: 9,
          borderRadius: 9,
          background: active ? accent : 'transparent',
        }}
      />
      {formatClock(seconds)}
    </div>
  );
}

/** A name that opens the page with that player's games. */
export function PlayerLink({
  player,
  name,
  onLeave,
  children = name,
}: {
  /** See `playerOn`. */
  player: string;
  name: string;
  /** Before the page changes. */
  onLeave?: () => void;
  children?: ReactNode;
}) {
  const own = useOwnPlayer();
  return (
    <Link to={playerPath(player, own)} className="cl-name" onClick={onLeave}>
      {children}
    </Link>
  );
}

interface PlayerBarProps {
  color: Color;
  name: string;
  rating: number | null;
  /** Whose avatar and country to show, see `playerOn`. Null if nobody can be asked. */
  player: string | null;
  /** Makes the name a link to the player's games, and is called before it opens them. */
  onLeave?: () => void;
  /** Time left; null hides the clock. */
  seconds: number | null;
  toMove: boolean;
}

export function PlayerBar({
  color,
  name,
  rating,
  player,
  onLeave,
  seconds,
  toMove,
}: PlayerBarProps) {
  const profile = useProfile(player);
  return (
    <div
      data-testid={`player-${color}`}
      style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, minWidth: 0 }}
    >
      <Avatar url={profile?.avatar ?? null} />
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 16,
        }}
      >
        <span
          style={{
            fontWeight: 700,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {onLeave && player ? <PlayerLink player={player} name={name} onLeave={onLeave} /> : name}
        </span>
        {rating !== null && <span style={{ color: 'var(--muted)' }}>({rating})</span>}
        <Flag country={profile?.country ?? null} />
      </div>
      {seconds !== null && <Clock seconds={seconds} color={color} active={toMove} />}
    </div>
  );
}
