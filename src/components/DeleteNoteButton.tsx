import { deleteNote } from '@/lib/db';
import DeleteItemButton from './DeleteItemButton';

export default function DeleteNoteButton({ noteId, description, onDeleted, disabled }: {
  noteId: string; description: string; onDeleted: () => void; disabled?: boolean;
}) {
  return <DeleteItemButton label={'Delete note from ' + description} title="Delete this note?" disabled={disabled}
    confirmation={`${description}\n\nThis note will be permanently deleted.`}
    onDelete={async () => { await deleteNote(noteId); onDeleted(); }} />;
}
