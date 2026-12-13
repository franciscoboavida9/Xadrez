import { useState } from 'react';
import { clockAt, type Color } from '@chess-review/core';
import { useProfile } from '../library/profiles';
import type { ReviewController } from './useReview';

/** chess.com uses a few codes of its own next to the ISO ones. */
const SPECIAL_FLAGS: Record<string, string> = {
  XE: 'gb-eng',
  XS: 'gb-sct',
  XW: 'gb-wls',
  XK: 'xk',
  XC: 'es-ct',
  XG: 'es-ga',
  XB: 'es-pv',
};
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function Flag({ country }: { country: string | null }) {
  if (!country || !/^[A-Z]{2}$/.test(country)) return null;
  const special = SPECIAL_FLAGS[country];
  // Other X codes, such as XX for "International", have no flag.
  if (!special && country.startsWith('X')) return null;
  const name = regionNames.of(country) ?? country;
  return (
    <img
      src={`/flags/${special ?? country.toLowerCase()}.svg`}
      alt={name}
      title={name}
      width={24}
      height={18}
      style={{ borderRadius: 3, flexShrink: 0 }}
    />
  );
}

export function Avatar({
  name,
  url,
  size = 44,
}: {
  name: string;
  url: string | null;
  size?: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const style = {
    width: size,
    height: size,
    borderRadius: 'var(--avatar-radius, 10px)',
    flexShrink: 0,
  };
  if (url && broken !== url)
    return (
      <img
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(url)}
        style={{ ...style, objectFit: 'cover' }}
      />
    );
  // Our own placeholder: a figure on a colour picked from the name.
  const hue = [...name.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <svg viewBox="0 0 44 44" aria-hidden="true" style={style}>
      <rect width="44" height="44" fill={`hsl(${hue} 34% 42%)`} />
      <circle cx="22" cy="17" r="7.5" fill={`hsl(${hue} 45% 82%)`} />
      <path d="M7 44c0-10 6-16 15-16s15 6 15 16z" fill={`hsl(${hue} 45% 82%)`} />
    </svg>
  );
}

export function formatClock(seconds: number): string {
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
  const accent = 'var(--clock-active, #5fd3bc)';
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
        minWidth: 'var(--clock-width, 116px)',
        padding: '6px 12px',
        borderRadius: 'var(--clock-radius, 10px)',
        background: white ? 'var(--clock-white, #f4f5f2)' : 'var(--clock-black, #23282d)',
        color: low ? (white ? '#c81e2b' : '#ff7a7f') : white ? '#1b1f23' : '#eef1f3',
        outline: active ? `3px solid ${accent}` : '1px solid rgb(128 128 128 / 0.35)',
        opacity: active ? 1 : 0.78,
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

export function PlayerBar({ ctl, color }: { ctl: ReviewController; color: Color }) {
  const { game, record, ply, fen } = ctl;
  const player = record[color];
  const onChessCom = record.source === 'chesscom' || Boolean(record.url?.includes('chess.com/'));
  const profile = useProfile(player.name, onChessCom);
  const seconds = clockAt(game, ply, color);
  const toMove: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  return (
    <div
      data-testid={`player-${color}`}
      style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, minWidth: 0 }}
    >
      <Avatar name={player.name} url={profile?.avatar ?? null} />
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
          {player.name}
        </span>
        {player.rating !== null && <span style={{ color: 'var(--muted)' }}>({player.rating})</span>}
        <Flag country={profile?.country ?? null} />
      </div>
      {seconds !== null && (
        <Clock seconds={seconds} color={color} active={toMove === color && ply < ctl.last} />
      )}
    </div>
  );
}
