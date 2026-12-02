import { STATUS, isOpen, isOverdue, isDueToday, workingDue, formatWhen, byUrgency } from './util.js';

function Card({ t, ctx, open, due = t.due_at, dueLabel = 'Due' }) {
  const s = STATUS[t.status];
  const late = isOverdue(t, due);
  return (
    <button className={`card ${t.priority === 'urgent' && isOpen(t) ? 'urgent' : ''}`} onClick={() => open(t.id)}>
      <div className="card-top">
        <span className="ref">#{t.ref}</span>
        {t.priority === 'urgent' && isOpen(t) && <span className="chip stop">Urgent</span>}
        <span className={`chip ${s.tone}`}>{s.label}</span>
      </div>
      <div className="card-title">{t.title}</div>
      <div className="card-meta">
        <span className={late ? 'late' : ''}>
          {late ? 'Overdue: ' : `${dueLabel} `}
          {formatWhen(due)}
        </span>
        {t.next_owner_id && (
          <span>
            Next: <strong>{t.next_owner_id === ctx.me.id ? 'You' : ctx.name(t.next_owner_id)}</strong>
          </span>
        )}
      </div>
      {t.status === 'blocked' && t.blocked_reason && <div className="card-block">Blocked: {t.blocked_reason}</div>}
    </button>
  );
}

function Section({ title, items, empty, render }) {
  if (!items.length && !empty) return null;
  return (
    <section>
      <h2 className="section">
        {title} <span>{items.length}</span>
      </h2>
      {items.length ? items.map(render) : <p className="empty small">{empty}</p>}
    </section>
  );
}

export function MyTasks({ tasks, ctx, open }) {
  const mine = tasks
    .filter((t) => t.assignee_id === ctx.me.id && ['allocated', 'started', 'blocked'].includes(t.status))
    .sort(byUrgency(workingDue));
  if (!mine.length) return <p className="empty">Nothing is assigned to you right now.</p>;
  const card = (t) => <Card key={t.id} t={t} ctx={ctx} open={open} due={workingDue(t)} />;
  return (
    <>
      <Section title="To start" items={mine.filter((t) => t.status === 'allocated')} render={card} />
      <Section title="In progress" items={mine.filter((t) => t.status === 'started')} render={card} />
      <Section title="Blocked" items={mine.filter((t) => t.status === 'blocked')} render={card} />
    </>
  );
}

export function Inbox({ tasks, ctx, open }) {
  const mine = tasks.filter((t) => t.accountable_id === ctx.me.id && isOpen(t)).sort(byUrgency(workingDue));
  if (!mine.length) return <p className="empty">No open work for your team.</p>;
  const card = (t) => <Card key={t.id} t={t} ctx={ctx} open={open} />;
  const pick = (...s) => mine.filter((t) => s.includes(t.status));
  return (
    <>
      <Section title="To allocate" items={pick('unallocated')} render={card} />
      <Section title="Returned to you" items={pick('returned')} render={card} />
      <Section title="Blocked" items={pick('blocked')} render={card} />
      <Section title="With the team" items={pick('allocated', 'started')} render={card} />
      <Section title="Awaiting the requester" items={pick('submitted')} render={card} />
    </>
  );
}

export function Raised({ tasks, ctx, open }) {
  const mine = tasks.filter((t) => t.requester_id === ctx.me.id);
  if (!mine.length) return <p className="empty">You have not raised any requests yet.</p>;
  const card = (t) => <Card key={t.id} t={t} ctx={ctx} open={open} />;
  const openOnes = mine.filter((t) => isOpen(t) && t.status !== 'submitted').sort(byUrgency());
  const done = mine
    .filter((t) => !isOpen(t))
    .sort((a, b) => new Date(b.closed_at) - new Date(a.closed_at))
    .slice(0, 20);
  return (
    <>
      <Section title="Confirm the result" items={mine.filter((t) => t.status === 'submitted')} render={card} />
      <Section title="In progress" items={openOnes} render={card} />
      <Section title="Finished" items={done} render={card} />
    </>
  );
}

export function Review({ tasks, ctx, open }) {
  const live = tasks.filter(isOpen);
  const card = (t) => <Card key={t.id} t={t} ctx={ctx} open={open} />;
  const urgent = live.filter((t) => t.priority === 'urgent').sort(byUrgency());
  const overdue = live.filter((t) => t.priority !== 'urgent' && isOverdue(t)).sort(byUrgency());
  const today = live.filter((t) => t.priority !== 'urgent' && !isOverdue(t) && isDueToday(t)).sort(byUrgency());
  const shown = new Set([...urgent, ...overdue, ...today].map((t) => t.id));
  const rest = live.filter((t) => !shown.has(t.id)).sort(byUrgency());
  return (
    <>
      <div className="stats">
        <div>
          <strong>{live.length}</strong>Open
        </div>
        <div>
          <strong>{urgent.length}</strong>Urgent
        </div>
        <div>
          <strong>{live.filter((t) => isOverdue(t)).length}</strong>Overdue
        </div>
        <div>
          <strong>{live.filter((t) => t.status === 'blocked').length}</strong>Blocked
        </div>
      </div>
      <Section title="Urgent, needing action" items={urgent} empty="No urgent work open." render={card} />
      <Section title="Overdue, needing a decision" items={overdue} empty="Nothing is overdue." render={card} />
      <Section title="Due today" items={today} empty="Nothing else is due today." render={card} />
      <Section title="Everything else open" items={rest} render={card} />
    </>
  );
}
