import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { STRENGTHS, type Strength } from '@chess-review/core';
import { updateSettings, useSettings } from '../settings';
import { SitePicker } from './SitePicker';
import { addPgn } from './sync';

/** The licence (AGPL-3.0) asks that everyone using the app can get its code. */
const SOURCE = 'https://github.com/franciscoboavida9/Xadrez';

const STRENGTH_LABEL: Record<Strength, string> = {
  fast: 'Fast',
  deep: 'Deep (about 3 times slower)',
};

export function SettingsForm() {
  const settings = useSettings();
  const [site, setSite] = useState(settings.site);
  const [names, setNames] = useState({ chesscom: settings.username, lichess: settings.lichess });
  const [strength, setStrength] = useState(settings.strength);
  const [saved, setSaved] = useState(false);
  const chesscom = names.chesscom.trim();
  const lichess = names.lichess.trim();
  const change = {
    ...(chesscom !== settings.username && { username: chesscom }),
    ...(lichess !== settings.lichess && { lichess }),
    ...(strength !== settings.strength && { strength }),
  };
  const changed = Object.keys(change).length > 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // To the games of the name that was entered.
    const renamed = 'username' in change || 'lichess' in change;
    const filled = { chesscom, lichess };
    const other = site === 'lichess' ? 'chesscom' : 'lichess';
    updateSettings({ ...change, ...(renamed && { site: filled[site] ? site : other }) });
    setSaved(true);
  };
  return (
    <form className="cl-form" onSubmit={submit}>
      <SitePicker site={site} onPick={setSite} big />
      <label>
        Username
        <span className="cl-form-row">
          <input
            className="cl-field"
            autoFocus={!settings.username && !settings.lichess}
            value={names[site]}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setNames({ ...names, [site]: event.target.value })}
          />
        </span>
      </label>
      <fieldset>
        <legend>Analysis</legend>
        <span className="cl-form-row">
          {STRENGTHS.map((option) => (
            <label key={option} className="cl-choice">
              <input
                type="radio"
                name="strength"
                checked={strength === option}
                onChange={() => setStrength(option)}
              />
              {STRENGTH_LABEL[option]}
            </label>
          ))}
        </span>
      </fieldset>
      <button
        type="submit"
        className="cl-btn cl-btn-primary"
        disabled={!(chesscom || lichess) || !changed}
      >
        {saved && !changed ? 'Saved' : 'Save'}
      </button>
      <a className="cl-link cl-source" href={SOURCE} target="_blank" rel="noreferrer">
        Source code (AGPL-3.0)
      </a>
    </form>
  );
}

export function PgnForm() {
  const navigate = useNavigate();
  const [pgn, setPgn] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await navigate(`/game/${await addPgn(pgn)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return (
    <form className="cl-form" onSubmit={(event) => void submit(event)}>
      <label>
        PGN
        <textarea
          autoFocus
          rows={6}
          className="cl-field"
          value={pgn}
          onChange={(event) => setPgn(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="cl-btn cl-btn-primary" disabled={!pgn.trim()}>
        Analyse this game
      </button>
    </form>
  );
}
