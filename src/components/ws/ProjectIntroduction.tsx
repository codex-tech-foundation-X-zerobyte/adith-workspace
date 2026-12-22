export type ProjectIntro = {
  summary: string; problem: string; audience: string; roadmap: string;
  progress_percent: number; progress_note: string; lead_name: string; team: string;
  visibility: string; landing_status: string;
} | null;

const L = ({ children }: { children: React.ReactNode }) => (
  <label style={{ display: 'grid', gap: 2, fontSize: 13 }}><span className="mut">{children}</span></label>
);

// Introduction editor on a project page. Publishing to HQ shares only these
// fields; tasks, code and private project details stay inside the company.
// Landing case study is separate: request here, group owner publishes.
export default function ProjectIntroduction({ intro, action, canWrite, isGroupOwner }: {
  intro: ProjectIntro;
  action: (formData: FormData) => Promise<void>;
  canWrite: boolean;
  isGroupOwner: boolean;
}) {
  const i = intro;
  return (
    <div className="gl cd" style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 18, flex: 1 }}>Project introduction</h3>
        <span className="chip">{i?.visibility === 'hq' ? 'Published to HQ' : 'Private'}</span>
        <span className="chip">{i?.landing_status === 'published' ? 'On landing page' : i?.landing_status === 'pending' ? 'Landing review pending' : 'Not on landing page'}</span>
      </div>
      <p className="mut" style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>
        Introduce this project to HQ: what it is, the roadmap, progress and who is working on it.
        Only this introduction is shared — tasks, code and private details stay inside the company.
      </p>
      {i && i.summary && (
        <div style={{ display: 'grid', gap: 8 }}>
          <p style={{ margin: 0, lineHeight: 1.6 }}>{i.summary}</p>
          <div aria-label={`Progress ${i.progress_percent}%`} style={{ height: 8, borderRadius: 99, background: 'var(--gb)', overflow: 'hidden' }}>
            <div style={{ width: `${i.progress_percent}%`, height: '100%', background: 'var(--ac)' }} />
          </div>
          <p className="mut" style={{ margin: 0, fontSize: 13 }}>{i.progress_percent}%{i.progress_note ? ` · ${i.progress_note}` : ''}{i.lead_name ? ` · Lead: ${i.lead_name}` : ''}</p>
        </div>
      )}
      {canWrite ? (
        <details>
          <summary className="pb" style={{ width: 'fit-content' }}>{i ? 'Edit introduction' : 'Write introduction'}</summary>
          <form action={action} style={{ display: 'grid', gap: 4, marginTop: 14 }}>
            <L>Summary — one or two sentences</L>
            <textarea name="summary" rows={2} maxLength={600} defaultValue={i?.summary ?? ''} required />
            <L>Problem it solves</L>
            <textarea name="problem" rows={3} maxLength={2000} defaultValue={i?.problem ?? ''} />
            <L>Who it is for</L>
            <input name="audience" maxLength={600} defaultValue={i?.audience ?? ''} />
            <L>Roadmap — one step per line</L>
            <textarea name="roadmap" rows={5} maxLength={4000} defaultValue={i?.roadmap ?? ''} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
              <div><L>Progress %</L><input name="progress_percent" type="number" min={0} max={100} defaultValue={i?.progress_percent ?? 0} /></div>
              <div><L>Lead</L><input name="lead_name" maxLength={140} defaultValue={i?.lead_name ?? ''} /></div>
            </div>
            <L>Progress note</L>
            <input name="progress_note" maxLength={1000} defaultValue={i?.progress_note ?? ''} />
            <L>Team — who is working on it</L>
            <textarea name="team" rows={2} maxLength={1000} defaultValue={i?.team ?? ''} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
              <div><L>Visibility</L>
                <select name="visibility" defaultValue={i?.visibility ?? 'private'} style={{ width: '100%' }}>
                  <option value="private">Private — company only</option>
                  <option value="hq">Publish to HQ</option>
                </select></div>
              <div><L>Landing page case study</L>
                <select name="landing_status" defaultValue={i?.landing_status ?? 'none'} style={{ width: '100%' }}>
                  <option value="none">Not requested</option>
                  <option value="pending">Request review</option>
                  {isGroupOwner && <option value="published">Publish on landing page</option>}
                  {isGroupOwner && <option value="rejected">Reject request</option>}
                </select></div>
            </div>
            <button className="pb pri" type="submit" style={{ width: 'fit-content', marginTop: 8 }}>Save introduction</button>
          </form>
        </details>
      ) : (
        <p className="mut" style={{ margin: 0, fontSize: 13 }}>Read-only for you — the owning company edits this introduction.</p>
      )}
    </div>
  );
}
