'use client';
import { useState } from 'react';

// A date and time picker that also tells the server which time zone the person is in.
export default function DateTimeField({ name = 'starts', label }: { name?: string; label: string }) {
  const [offset] = useState(() => (typeof window === 'undefined' ? 0 : new Date().getTimezoneOffset()));
  return (
    <div>
      <label htmlFor={name} className="mut" style={{ fontSize: 13 }}>{label}</label>
      <input id={name} name={name} type="datetime-local" required style={{ marginBottom: 0 }} />
      <input type="hidden" name="tzoffset" value={offset} />
    </div>
  );
}
