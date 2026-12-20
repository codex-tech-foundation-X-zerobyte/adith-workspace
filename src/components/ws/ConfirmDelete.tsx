'use client';

// A delete button that always asks first. The server action and the database
// row-level security still decide whether the delete is allowed.
export default function ConfirmDelete({ action, label = 'Delete', what, style }: {
  action: (formData: FormData) => Promise<void>; label?: string; what: string; style?: React.CSSProperties;
}) {
  return (
    <form action={action} style={style} onSubmit={(e) => { if (!window.confirm(`Delete ${what}? This cannot be undone.`)) e.preventDefault(); }}>
      <button type="submit" className="pb" style={{ color: 'var(--no)', height: 34 }}>{label}</button>
    </form>
  );
}
