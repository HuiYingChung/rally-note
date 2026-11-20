import styles from './PagerButton.module.css';

type Props = {
  direction: 'previous' | 'next';
  label: string;
  onClick: () => void;
  disabled?: boolean;
};

export default function PagerButton({ direction, label, onClick, disabled }: Props) {
  return (
    <button type="button" className={styles.button} aria-label={label} disabled={disabled} onClick={onClick}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
        <path d={direction === 'previous' ? 'M12 1 2 8l10 7Z' : 'm4 1 10 7-10 7Z'} />
      </svg>
    </button>
  );
}
