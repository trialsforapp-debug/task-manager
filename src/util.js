export const STATUS = {
  unallocated: { label: 'Waiting for allocation', tone: 'wait' },
  allocated: { label: 'Allocated', tone: 'go' },
  started: { label: 'Started', tone: 'go' },
  blocked: { label: 'Blocked', tone: 'stop' },
  returned: { label: 'Returned to lead', tone: 'wait' },
  submitted: { label: 'Awaiting confirmation', tone: 'check' },
  closed: { label: 'Closed', tone: 'done' },
  cancelled: { label: 'Cancelled', tone: 'done' },
};

export const EVENT = {
  created: 'raised the request',
  allocated: 'allocated the task',
  reassigned: 'reassigned the task',
  started: 'started work',
  resumed: 'resumed work',
  blocked: 'flagged a blocker',
  returned: 'returned the task to the lead',
  submitted: 'marked the work done',
  rework: 'asked for more work',
  closed: 'confirmed and closed the task',
  cancelled: 'cancelled the task',
  note: 'added a note',
};

export const ROLE = { founder: 'Founder', lead: 'Team lead', member: 'Team member' };

export const isOpen = (t) => t.status !== 'closed' && t.status !== 'cancelled';

// The deadline that applies to the person doing or supervising the work.
export const workingDue = (t) => t.internal_due_at || t.due_at;

export const isOverdue = (t, iso = t.due_at) =>
  isOpen(t) && t.status !== 'submitted' && new Date(iso) < new Date();

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function isDueToday(t) {
  return isOpen(t) && sameDay(new Date(t.due_at), new Date());
}

export function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay(d, now)) return `Today, ${time}`;
  if (sameDay(d, tomorrow)) return `Tomorrow, ${time}`;
  if (sameDay(d, yesterday)) return `Yesterday, ${time}`;
  const day = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${time}`;
}

// Value for a datetime-local input, in the phone's own time zone.
export function toLocalInput(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

// Urgent first, then the earliest deadline.
export function byUrgency(dueOf = (t) => t.due_at) {
  return (a, b) => {
    if (a.priority !== b.priority) return a.priority === 'urgent' ? -1 : 1;
    return new Date(dueOf(a)) - new Date(dueOf(b));
  };
}
