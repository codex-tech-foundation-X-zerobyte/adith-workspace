'use client';

import { useState } from 'react';

// Delete a project that is done or no longer valid (Samuel, 21 Dec 2026).
// Type the project name to confirm. Soft-delete: the project and its tasks
// disappear everywhere, but the company admin (or group owner for HQ
// projects) can restore it from Deleted projects. The database decides who
// may delete; this card only renders for them.
export function DeleteProjectCard({ action, name, taskCount, scopeLabel }: {
  action: (formData: FormData) => Promise<void>;
  name: string; taskCount: number; scopeLabel: string;
}) {
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const match = typed.trim() === name;
  return (
    <div className="gl cd" style={{ display: 'grid', gap: 10 }}>
      <div className="mono mut">Delete project</div>
      <p className="mut" style={{ fontSize: 14, margin: 0, lineHeight: 1.55 }}>
        When this project is done or no longer valid, delete it. It and its {taskCount} task{taskCount === 1 ? '' : 's'} will
        disappear from {scopeLabel}. Nothing is destroyed: you can restore it any time from Deleted projects.
      </p>
      {!open ? (
        <button type="button" className="pb" style={{ color: 'var(--no)', width: 'fit-content' }} onClick={() => setOpen(true)}>
          Delete this project
        </button>
      ) : (
        <form action={action} style={{ display: 'grid', gap: 10 }}>
          <label htmlFor="confirm_name" style={{ fontSize: 13 }}>
            Type <strong>{name}</strong> to confirm
          </label>
          <input id="confirm_name" name="confirm_name" className="in" value={typed}
            onChange={(e) => setTyped(e.target.value)} autoComplete="off"
            placeholder={name} style={{ maxWidth: 420 }} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="submit" className="pb" disabled={!match}
              style={{ color: match ? '#fff' : 'var(--mut)', background: match ? 'var(--no)' : 'transparent', borderColor: 'var(--no)', opacity: match ? 1 : 0.55 }}>
              Delete project
            </button>
            <button type="button" className="pb" onClick={() => { setOpen(false); setTyped(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

export type DeletedProject = { id: string; name: string; deleted_at: string | null };

// Deleted projects, visible only to whoever may restore them (the database
// hides them from everyone else).
export function DeletedProjects({ projects, restoreAction }: {
  projects: DeletedProject[];
  restoreAction: (id: string) => Promise<void>;
}) {
  if (projects.length === 0) return null;
  return (
    <details className="gl cd" style={{ marginTop: 16 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
        Deleted projects ({projects.length})
      </summary>
      <p className="mut" style={{ fontSize: 14, margin: '10px 0 4px', lineHeight: 1.55 }}>
        Deleted projects and their tasks are hidden everywhere. Restore brings a project back exactly as it was.
      </p>
      <div style={{ display: 'grid' }}>
        {projects.map((p) => (
          <div key={p.id} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid var(--gb)', padding: '12px 0' }}>
            <span style={{ flex: 1, minWidth: 180, overflowWrap: 'anywhere' }}>{p.name}</span>
            {p.deleted_at && <span className="mut" style={{ fontSize: 13 }}>Deleted {new Date(p.deleted_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
            <form action={restoreAction.bind(null, p.id)}>
              <button type="submit" className="pb" style={{ height: 36 }}>Restore</button>
            </form>
          </div>
        ))}
      </div>
    </details>
  );
}
