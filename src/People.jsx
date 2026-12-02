import { useState } from 'react';
import { supabase, action } from './supabase.js';
import { ROLE } from './util.js';

function PersonEditor({ p, ctx, onChanged, pending }) {
  const [role, setRole] = useState(p.role);
  const [team, setTeam] = useState(p.team_id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isMe = p.id === ctx.me.id;

  async function save(approved) {
    setBusy(true);
    setError('');
    try {
      await action('set_profile_access', { p_user: p.id, p_approved: approved, p_role: role, p_team_id: team || null });
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="person">
      <div className="person-head">
        <strong>{p.full_name}</strong>
        {isMe && <span className="chip done">You</span>}
        <small>
          {[p.post, p.mobile].filter(Boolean).join(' · ')}
        </small>
      </div>
      <div className="row">
        <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team">
          <option value="">No team</option>
          {ctx.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" disabled={isMe}>
          {Object.entries(ROLE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => save(true)}>
          {pending ? 'Approve' : 'Save'}
        </button>
        {!pending && !isMe && (
          <button className="btn danger" disabled={busy} onClick={() => save(false)}>
            Remove access
          </button>
        )}
      </div>
    </div>
  );
}

export default function People({ ctx, onChanged }) {
  const { me } = ctx;
  const [teamName, setTeamName] = useState('');
  const [error, setError] = useState('');
  const isFounder = me.role === 'founder';
  const pending = ctx.people.filter((p) => !p.approved);
  const approved = ctx.people.filter((p) => p.approved);

  async function addTeam(e) {
    e.preventDefault();
    setError('');
    try {
      await action('add_team', { p_name: teamName });
      setTeamName('');
      window.location.reload();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      {isFounder && (
        <>
          <h2 className="section">
            Waiting for approval <span>{pending.length}</span>
          </h2>
          {pending.length ? (
            pending.map((p) => <PersonEditor key={p.id} p={p} ctx={ctx} onChanged={onChanged} pending />)
          ) : (
            <p className="empty small">No one is waiting.</p>
          )}
          <h2 className="section">
            Approved people <span>{approved.length}</span>
          </h2>
          {approved.map((p) => (
            <PersonEditor key={p.id} p={p} ctx={ctx} onChanged={onChanged} />
          ))}
          <h2 className="section">Teams</h2>
          <p className="muted">{ctx.teams.map((t) => t.name).join(', ')}</p>
          <form className="row" onSubmit={addTeam}>
            <input required placeholder="New team name" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
            <button className="btn">Add</button>
          </form>
          {error && <p className="error">{error}</p>}
        </>
      )}
      {!isFounder && (
        <>
          <div className="person">
            <div className="person-head">
              <strong>{me.full_name}</strong>
              <small>{[me.post, ROLE[me.role], ctx.team(me.team_id)].filter(Boolean).join(' · ')}</small>
            </div>
          </div>
          <h2 className="section">Colleagues</h2>
          {approved
            .filter((p) => p.id !== me.id)
            .map((p) => (
              <div className="person" key={p.id}>
                <div className="person-head">
                  <strong>{p.full_name}</strong>
                  <small>{[p.post, ROLE[p.role], ctx.team(p.team_id)].filter(Boolean).join(' · ')}</small>
                </div>
              </div>
            ))}
        </>
      )}
      <button className="btn link signout" onClick={() => supabase.auth.signOut()}>
        Sign out
      </button>
    </>
  );
}
