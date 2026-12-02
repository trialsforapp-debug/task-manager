import { useState } from 'react';
import { action } from './supabase.js';
import { toLocalInput } from './util.js';

export default function NewTask({ ctx, onCancel, onCreated }) {
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  tomorrow.setMinutes(0, 0, 0);
  const [form, setForm] = useState({
    title: '',
    instruction: '',
    team_id: '',
    due: toLocalInput(tomorrow),
    priority: 'routine',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const lead = ctx.people.find((p) => p.team_id === form.team_id && p.role === 'lead' && p.approved);
  const founder = ctx.people.find((p) => p.role === 'founder' && p.approved);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await action('create_task', {
        p_title: form.title,
        p_instruction: form.instruction,
        p_team_id: form.team_id,
        p_due_at: new Date(form.due).toISOString(),
        p_priority: form.priority,
      });
      await onCreated();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <header className="bar">
        <button className="back" onClick={onCancel}>
          ‹ Cancel
        </button>
        <h1>New request</h1>
      </header>
      <form className="content form" onSubmit={submit}>
        <label>
          What is needed?
          <input required maxLength={120} value={form.title} onChange={set('title')} placeholder="Short title" />
        </label>
        <label>
          Instruction
          <textarea rows={4} value={form.instruction} onChange={set('instruction')} placeholder="Details the team needs" />
        </label>
        <label>
          Which team should do it?
          <select required value={form.team_id} onChange={set('team_id')}>
            <option value="">Choose a team</option>
            {ctx.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {form.team_id && (
          <p className="hint">
            Goes to <strong>{(lead || founder)?.full_name}</strong> for allocation
            {!lead && ' (this team has no lead yet)'}.
          </p>
        )}
        <label>
          Needed by
          <input type="datetime-local" required value={form.due} onChange={set('due')} />
        </label>
        <fieldset className="seg">
          <legend>Priority</legend>
          {['routine', 'urgent'].map((p) => (
            <label key={p} className={form.priority === p ? 'on' : ''}>
              <input type="radio" name="priority" value={p} checked={form.priority === p} onChange={set('priority')} />
              {p === 'routine' ? 'Routine' : 'Urgent'}
            </label>
          ))}
        </fieldset>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send request'}
        </button>
      </form>
    </div>
  );
}
