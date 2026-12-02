/**
 * Segmented tab switch — the New App's one tab control (src/design-system/primitives/Segmented):
 * a white thumb on a warm track, neutral (no red — a selected filter is state, not an action).
 */
export function Segmented({
  options,
  selected,
  onSelect,
}: {
  options: { key: string; label: string }[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="inline-flex gap-0.5 rounded-full bg-surface-alt p-[3px]" role="tablist">
      {options.map((o, i) => {
        const on = i === selected;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(i)}
            className={`h-[34px] whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition ${on ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
