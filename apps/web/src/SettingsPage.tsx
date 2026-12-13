import { useState } from 'react';
import { Link } from 'react-router';
import { STRENGTHS, updateSettings, useSettings, type Strength } from './settings';
import { store, type Backup } from './storage';

const STRENGTH_LABEL: Record<Strength, string> = {
  fast: 'Fast (a few seconds per game)',
  deep: 'Deep (about four times slower)',
};

async function downloadBackup(): Promise<void> {
  const blob = new Blob([JSON.stringify(await store.exportAll())], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `chess-review-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export function SettingsPage() {
  const settings = useSettings();
  const [username, setUsername] = useState(settings.username);
  const [message, setMessage] = useState<string | null>(null);

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      await store.importAll(JSON.parse(await file.text()) as Backup);
      setMessage('Backup imported.');
    } catch (error) {
      setMessage(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-4 py-6">
      <header className="flex items-center gap-4">
        <Link to="/" className="btn">
          ← My games
        </Link>
        <h1 className="text-3xl font-extrabold">Settings</h1>
      </header>
      <form
        className="card grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          updateSettings({ username: username.trim() });
          setMessage('Saved.');
        }}
      >
        <label className="grid gap-2 font-bold">
          chess.com username
          <input
            className="field font-normal"
            value={username}
            autoComplete="off"
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!username.trim()}>
          Save
        </button>
      </form>
      <section className="card grid gap-3">
        <label className="grid gap-2 font-bold">
          Analysis strength
          <select
            className="field font-normal"
            value={settings.strength}
            onChange={(event) => updateSettings({ strength: event.target.value as Strength })}
          >
            {STRENGTHS.map((strength) => (
              <option key={strength} value={strength}>
                {STRENGTH_LABEL[strength]}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-(--muted)">
          Each strength keeps its own results, so games are analysed again after a change. Elo
          estimates are tuned for Fast.
        </p>
      </section>
      <section className="card grid gap-4">
        <div>
          <h2 className="font-bold">Your data</h2>
          <p className="text-(--muted)">
            Games and analyses live in this browser only. Use a backup to move them to another
            device.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn" onClick={() => void downloadBackup()}>
            Export backup
          </button>
          <label className="btn cursor-pointer">
            Import backup
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => void importFile(event.target.files?.[0])}
            />
          </label>
        </div>
      </section>
      <p role="status">{message}</p>
    </main>
  );
}
