import { SITE_KEYS, SITES, type Site } from './sites';

/** The sites by logo and name: `big` in the form, and above the list to go from one to the other. */
export function SitePicker({
  site,
  onPick,
  big = false,
}: {
  site: Site;
  onPick: (site: Site) => void;
  big?: boolean;
}) {
  return (
    <div className="cl-sites" data-big={big} role="group" aria-label="Site">
      {SITE_KEYS.map((key) => (
        <button key={key} type="button" aria-pressed={site === key} onClick={() => onPick(key)}>
          <img src={SITES[key].logo} alt="" />
          {SITES[key].label}
        </button>
      ))}
    </div>
  );
}
