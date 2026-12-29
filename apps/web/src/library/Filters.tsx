import { useState } from 'react';
import type { TimeClass } from '@chess-review/core';
import { Icon } from '../review/icons';
import blackKing from '../review/pieces/bK.svg';
import whiteKing from '../review/pieces/wK.svg';
import type { GameFilter } from './games';
import { Glyph } from './glyphs';

export const SPEED = {
  bullet: { glyph: 'bullet', label: 'Bullet' },
  blitz: { glyph: 'blitz', label: 'Blitz' },
  rapid: { glyph: 'rapid', label: 'Rapid' },
  daily: { glyph: 'correspondence', label: 'Daily' },
  unknown: null,
} as const;

const COLORS = [
  { color: 'white', king: whiteKing, label: 'Games as White' },
  { color: 'black', king: blackKing, label: 'Games as Black' },
] as const;

/**
 * One button per time control, and one that opens the colours and the openings. Pressing an active
 * one again shows every game.
 */
export function Filters({
  filter,
  openings,
  onChange,
}: {
  filter: GameFilter;
  /** The ones to choose from. */
  openings: string[];
  onChange: (filter: GameFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const { speed, color, opening } = filter;
  // Until the list is loaded, the chosen one is not among its openings.
  const choices = !opening || openings.includes(opening) ? openings : [opening, ...openings];
  return (
    <>
      <div className="cl-speeds" role="group" aria-label="Time control">
        {(Object.keys(SPEED) as TimeClass[]).map((key) => {
          const option = SPEED[key];
          return (
            option && (
              <button
                key={key}
                type="button"
                className="cl-btn"
                aria-label={option.label}
                title={option.label}
                aria-pressed={speed === key}
                onClick={() => onChange({ ...filter, speed: speed === key ? null : key })}
              >
                <span data-speed={key}>
                  <Glyph name={option.glyph} size={22} />
                </span>
              </button>
            )
          );
        })}
        <button
          type="button"
          className="cl-btn cl-filter"
          aria-label="Colour and opening"
          title="Colour and opening"
          aria-expanded={open}
          data-active={Boolean(color || opening)}
          onClick={() => setOpen(!open)}
        >
          <Icon name="filter" size={22} />
        </button>
      </div>
      {open && (
        <div className="cl-speeds cl-more-filters" role="group" aria-label="Colour and opening">
          {COLORS.map(({ color: key, king, label }) => (
            <button
              key={key}
              type="button"
              className="cl-btn"
              aria-label={label}
              title={label}
              aria-pressed={color === key}
              onClick={() => onChange({ ...filter, color: color === key ? null : key })}
            >
              <img src={king} alt="" width={30} height={30} />
            </button>
          ))}
          <select
            className="cl-field"
            aria-label="Opening"
            value={opening ?? ''}
            onChange={(event) => onChange({ ...filter, opening: event.target.value || null })}
          >
            <option value="">All openings</option>
            {choices.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}
