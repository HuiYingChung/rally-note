import styles from './WrappingSelect.module.css';

type Option = { value: string; label: string; disabled?: boolean };

type Props = {
  id: string;
  value: string;
  options: readonly Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
};

export function DropdownChevron() {
  return <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="m3 6 5 5 5-5" />
  </svg>;
}

export function DropdownDisplay({ label }: { label: string }) {
  return <span className={styles.display} aria-hidden="true">
    <span>{label}</span>
    <DropdownChevron />
  </span>;
}

export default function WrappingSelect({ id, value, options, onChange, disabled }: Props) {
  const selected = options.find(option => option.value === value) ?? options[0];
  return <div className={styles.control}>
    <select id={id} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
    <DropdownDisplay label={selected?.label ?? ''} />
  </div>;
}
