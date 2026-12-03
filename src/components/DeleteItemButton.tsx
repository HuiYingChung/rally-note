'use client';

import { useEffect, useId, useRef, useState } from 'react';

export default function DeleteItemButton({ label, title, confirmation, onDelete, disabled, text }: {
  label: string;
  title: string;
  confirmation: string;
  onDelete: () => Promise<void>;
  disabled?: boolean;
  text?: string;
}) {
  const locked = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      cancel.current?.focus();
    }
  }, [open]);

  async function remove() {
    if (locked.current) return;
    locked.current = true;
    dialog.current?.close();
    setBusy(true);
    setFailed(false);
    try {
      await onDelete();
    } catch {
      setFailed(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return <>
    <button type="button" className={text ? 'clear-data-link' : 'delete-item'} aria-label={label}
      title={text ? undefined : label} aria-haspopup="dialog" disabled={disabled || busy} onClick={() => setOpen(true)}>
      {text || <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M3.5 6.5h17M9 6.5v-2A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5v2M6 6.5l.9 13a1.5 1.5 0 0 0 1.5 1.5h7.2a1.5 1.5 0 0 0 1.5-1.5l.9-13M10 10v7M14 10v7" />
      </svg>}
    </button>
    {open && <dialog ref={dialog} className="delete-dialog" aria-labelledby={uid + '-title'}
      aria-describedby={uid + '-message'} onClose={() => setOpen(false)}>
      <h2 id={uid + '-title'}>{title}</h2>
      <p id={uid + '-message'}>{confirmation}</p>
      <div className="action-stack">
        <button ref={cancel} type="button" className="btn-primary" onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="button" className="btn-danger" onClick={remove}>{text || 'Delete'}</button>
      </div>
    </dialog>}
    {failed && <p className="delete-error" role="alert">Could not complete the deletion. Please try again.</p>}
  </>;
}
