import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export interface Tab<T> {
  name: T;
  label: string;
  icon: IconName;
}

/** Tabs in the bar on top of the panel. */
export function Tabs<T extends string>({
  tabs,
  selected,
  onSelect,
  busy,
}: {
  tabs: readonly Tab<T>[];
  selected: T;
  onSelect: (name: T) => void;
  /** Stands in a tab instead of its name. */
  busy?: Partial<Record<T, ReactNode>>;
}) {
  return (
    <div className="cl-tabs" role="tablist">
      {tabs.map(({ name, label, icon }) => (
        <button
          key={name}
          type="button"
          role="tab"
          aria-selected={selected === name}
          aria-label={label}
          onClick={() => onSelect(name)}
        >
          {busy?.[name] ?? (
            <>
              <Icon name={icon} size={20} />
              {label}
            </>
          )}
        </button>
      ))}
    </div>
  );
}
