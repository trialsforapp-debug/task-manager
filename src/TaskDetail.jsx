import { useEffect, useState } from 'react';
import { supabase, action } from './supabase.js';
import { STATUS, EVENT, isOpen, isOverdue, formatWhen, toLocalInput } from './util.js';

const FORMS = {
  done: { rpc: 'submit_task', param: 'p_result', title: 'Work done', label: 'What was the result? (optional)', button: 'Submit result' },
  blocked: { rpc: 'block_task', param: 'p_reason', title: 'Blocked', label: 'What is blocking the work?', button: 'Flag blocker', required: true },
  return: { rpc: 'return_task', param: 'p_reason', title: 'Return to lead', label: 'Why can you not do this?', button: 'Return task', required: true },
  rework: { rpc: 'rework_task', param: 'p_reason', title: 'Needs more work', label: 'What still needs to be done?', button: 'Send back', required: true },
  cancel: { rpc: 'cancel_task', param: 'p_reason', title: 'Cancel request', label: 'Reason (optional)', button: 'Cancel this request' },
  note: { rpc: 'add_note', param: 'p_note', title: 'Add a note', label: 'Note', button: 'Add note', required: true },
};

export default function TaskDetail({ task, ctx, onBack, onChanged }) {
  const { me } = ctx;
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState(null);
  const [text, setText] = useState('');
  const [assignee, setAssignee] = useState(task.assignee_id || '');
  const [internalDue, setInternalDue] = useState(task.internal_due_at ? toLocalInput(new Date(task.internal_due_at)) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase
      .from('task_events')
      .select('*')
      .eq('task_id', task.id)
      .order('created_at')
      .then(({ data }) => setEvents(data || []));
  }, [task.id, task.updated_at, busy]);

  const isAssignee = task.assignee_id === me.id;
  const isAccountable = task.accountable_id === me.id;
  const isRequester = task.requester_id === me.id;
  const seesInternal = isAssignee || isAccountable || me.role === 'founder';
  const s = STATUS[task.status];

  async function run(rpc, params) {
    setBusy(true);
    setError('');
    try {
      await action(rpc, { p_task: task.id, ...params });
      setForm(null);
      setText('');
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const openForm = (f) => {
    setForm(form === f ? null : f);
    setText('');
    setError('');
  };

  const candidates = ctx.people.filter((p) => p.approved && (p.team_id === task.team_id || p.id === task.accountable_id));

  const buttons = [];
  if (isAssignee && task.status === 'allocated') buttons.push({ label: 'Started', primary: true, go: () => run('start_task') });
  if (isAssignee && task.status === 'blocked') buttons.push({ label: 'Resume work', primary: true, go: () => run('start_task') });
  if (isAssignee && ['allocated', 'started', 'blocked'].includes(task.status)) {
    buttons.push({ label: 'Work done', primary: task.status === 'started', go: () => openForm('done') });
    if (task.status !== 'blocked') buttons.push({ label: 'Blocked', go: () => openForm('blocked') });
    buttons.push({ label: 'Return to lead', go: () => openForm('return') });
  }
  if (isAccountable && ['unallocated', 'returned'].includes(task.status))
    buttons.push({ label: 'Allocate', primary: true, go: () => openForm('allocate') });
  if (isAccountable && ['allocated', 'started', 'blocked'].includes(task.status))
    buttons.push({ label: 'Reassign', go: () => openForm('allocate') });
  if (isRequester && task.status === 'submitted') {
    buttons.push({ label: 'Confirm and close', primary: true, go: () => run('close_task') });
    buttons.push({ label: 'Needs more work', go: () => openForm('rework') });
  }
  buttons.push({ label: 'Add note', go: () => openForm('note') });
  if (isRequester && isOpen(task)) buttons.push({ label: 'Cancel request', danger: true, go: () => openForm('cancel') });

  const f = FORMS[form];

  return (
    <div className="screen">
      <header className="bar">
        <button className="back" onClick={onBack}>
          ‹ Back
        </button>
        <span className="ref">#{task.ref}</span>
      </header>
      <main className="content detail">
        <div className="card-top">
          {task.priority === 'urgent' && isOpen(task) && <span className="chip stop">Urgent</span>}
          <span className={`chip ${s.tone}`}>{s.label}</span>
        </div>
        <h2 className="title">{task.title}</h2>
        {task.instruction && <p className="instruction">{task.instruction}</p>}

        {task.next_owner_id && (
          <div className="next">
            Next action: <strong>{task.next_owner_id === me.id ? 'You' : ctx.name(task.next_owner_id)}</strong>
          </div>
        )}
        {task.status === 'blocked' && task.blocked_reason && (
          <div className="banner stop">
            <strong>Blocked.</strong> {task.blocked_reason}
          </div>
        )}
        {task.result_note && ['submitted', 'closed'].includes(task.status) && (
          <div className="banner check">
            <strong>Result.</strong> {task.result_note}
          </div>
        )}

        <dl className="facts">
          <dt>Requested by</dt>
          <dd>
            {ctx.name(task.requester_id)}
            {task.requester_team_id && <small> · {ctx.team(task.requester_team_id)}</small>}
          </dd>
          <dt>Team</dt>
          <dd>{ctx.team(task.team_id)}</dd>
          <dt>Accountable</dt>
          <dd>{ctx.name(task.accountable_id)}</dd>
          <dt>Doing the work</dt>
          <dd>{task.assignee_id ? ctx.name(task.assignee_id) : 'Not allocated yet'}</dd>
          <dt>Requester's deadline</dt>
          <dd className={isOverdue(task) ? 'late' : ''}>{formatWhen(task.due_at)}</dd>
          {seesInternal && task.internal_due_at && (
            <>
              <dt>Internal deadline</dt>
              <dd className={isOverdue(task, task.internal_due_at) ? 'late' : ''}>{formatWhen(task.internal_due_at)}</dd>
            </>
          )}
        </dl>

        <div className="actions">
          {buttons.map((b) => (
            <button
              key={b.label}
              className={`btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`}
              disabled={busy}
              onClick={b.go}
            >
              {b.label}
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}

        {form === 'allocate' && (
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault();
              run('allocate_task', {
                p_assignee: assignee,
                p_internal_due_at: internalDue ? new Date(internalDue).toISOString() : null,
              });
            }}
          >
            <h3>Who will do this?</h3>
            <label>
              Person
              <select required value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">Choose a person</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                    {p.id === me.id ? ' (me)' : p.post ? ` · ${p.post}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Internal deadline (optional, before {formatWhen(task.due_at)})
              <input type="datetime-local" value={internalDue} onChange={(e) => setInternalDue(e.target.value)} />
            </label>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Saving…' : 'Allocate'}
            </button>
          </form>
        )}

        {f && (
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault();
              run(f.rpc, { [f.param]: text });
            }}
          >
            <h3>{f.title}</h3>
            <label>
              {f.label}
              <textarea rows={3} autoFocus required={f.required} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <button className={`btn ${form === 'cancel' ? 'danger' : 'primary'}`} disabled={busy}>
              {busy ? 'Saving…' : f.button}
            </button>
          </form>
        )}

        <h3 className="section">History</h3>
        <ol className="history">
          {events.map((e) => (
            <li key={e.id}>
              <div>
                <strong>{e.actor_id === me.id ? 'You' : ctx.name(e.actor_id)}</strong> {EVENT[e.action] || e.action}
              </div>
              {e.note && <p>{e.note}</p>}
              <time>{formatWhen(e.created_at)}</time>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
