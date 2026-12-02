import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, configured } from './supabase.js';
import { SignIn, Register, Pending } from './Auth.jsx';
import { MyTasks, Inbox, Raised, Review } from './Lists.jsx';
import TaskDetail from './TaskDetail.jsx';
import NewTask from './NewTask.jsx';
import People from './People.jsx';
import { isOpen } from './util.js';

function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [teams, setTeams] = useState([]);
  const [profile, setProfile] = useState(undefined);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;

  const loadProfile = useCallback(async () => {
    if (!userId) return;
    const [t, p] = await Promise.all([
      supabase.from('teams').select('*').order('name'),
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    ]);
    setTeams(t.data || []);
    setProfile(p.data || null);
  }, [userId]);

  useEffect(() => {
    setProfile(undefined);
    loadProfile();
  }, [loadProfile]);

  if (!configured) {
    return (
      <div className="gate">
        <div className="panel">
          <h2>Setup needed</h2>
          <p className="muted">
            Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the site's environment variables, then redeploy.
          </p>
        </div>
      </div>
    );
  }
  if (session === undefined) return <div className="loading">Loading…</div>;
  if (!session) return <SignIn />;
  if (profile === undefined) return <div className="loading">Loading…</div>;
  if (!profile) return <Register teams={teams} onDone={loadProfile} />;
  if (!profile.approved) return <Pending profile={profile} onRefresh={loadProfile} />;
  return <Main me={profile} teams={teams} reloadProfile={loadProfile} />;
}

function Main({ me, teams, reloadProfile }) {
  const hash = useHash();
  const [tab, setTab] = useState(me.role === 'founder' ? 'review' : 'mine');
  const [tasks, setTasks] = useState(null);
  const [people, setPeople] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [t, p] = await Promise.all([
      supabase.from('tasks').select('*').order('due_at'),
      supabase.from('profiles').select('*').order('full_name'),
    ]);
    if (t.error || p.error) {
      setError('Could not load. Check your connection and try again.');
      return;
    }
    setError('');
    setTasks(t.data);
    setPeople(p.data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const ctx = useMemo(() => {
    const personById = Object.fromEntries(people.map((p) => [p.id, p]));
    const teamById = Object.fromEntries(teams.map((t) => [t.id, t]));
    return {
      me,
      teams,
      people,
      name: (id) => personById[id]?.full_name || '—',
      team: (id) => teamById[id]?.name || '—',
    };
  }, [me, teams, people]);

  const open = (id) => (window.location.hash = `task/${id}`);
  const back = () => (window.history.length > 1 ? window.history.back() : (window.location.hash = ''));

  if (tasks === null) return <div className="loading">{error || 'Loading…'}</div>;

  const taskId = hash.startsWith('#task/') ? hash.slice(6) : null;
  const openTask = taskId && tasks.find((t) => t.id === taskId);

  if (hash === '#new') {
    return (
      <NewTask
        ctx={ctx}
        onCancel={back}
        onCreated={async () => {
          await load();
          setTab('raised');
          window.location.hash = '';
        }}
      />
    );
  }
  if (taskId) {
    return openTask ? (
      <TaskDetail task={openTask} ctx={ctx} onBack={back} onChanged={load} />
    ) : (
      <div className="screen">
        <header className="bar">
          <button className="back" onClick={() => (window.location.hash = '')}>
            ‹ Back
          </button>
        </header>
        <p className="empty">This task is not available to you.</p>
      </div>
    );
  }

  const isLeader = me.role !== 'member' || tasks.some((t) => t.accountable_id === me.id);
  const inboxCount = tasks.filter((t) => isOpen(t) && t.accountable_id === me.id && t.next_owner_id === me.id).length;
  const mineCount = tasks.filter((t) => t.assignee_id === me.id && t.next_owner_id === me.id).length;
  const raisedCount = tasks.filter((t) => t.requester_id === me.id && t.status === 'submitted').length;
  const pendingPeople = me.role === 'founder' ? people.filter((p) => !p.approved).length : 0;

  const tabs = [
    me.role === 'founder' && { id: 'review', label: 'Review' },
    { id: 'mine', label: 'My Tasks', count: mineCount },
    isLeader && { id: 'inbox', label: 'Inbox', count: inboxCount },
    { id: 'raised', label: 'Raised', count: raisedCount },
    { id: 'more', label: me.role === 'founder' ? 'People' : 'Me', count: pendingPeople },
  ].filter(Boolean);
  const current = tabs.some((t) => t.id === tab) ? tab : 'mine';

  const titles = {
    review: 'Morning Review',
    mine: 'My Tasks',
    inbox: 'Team Inbox',
    raised: 'Requests I Raised',
    more: me.role === 'founder' ? 'People' : 'My profile',
  };

  return (
    <div className="screen">
      <header className="bar">
        <h1>{titles[current]}</h1>
        <button className="refresh" onClick={load} aria-label="Refresh">
          ↻
        </button>
      </header>
      {error && <p className="error pad">{error}</p>}
      <main className="content">
        {current === 'review' && <Review tasks={tasks} ctx={ctx} open={open} />}
        {current === 'mine' && <MyTasks tasks={tasks} ctx={ctx} open={open} />}
        {current === 'inbox' && <Inbox tasks={tasks} ctx={ctx} open={open} />}
        {current === 'raised' && <Raised tasks={tasks} ctx={ctx} open={open} />}
        {current === 'more' && (
          <People
            ctx={ctx}
            onChanged={async () => {
              await load();
              await reloadProfile();
            }}
          />
        )}
      </main>
      {current !== 'more' && (
        <button className="fab" onClick={() => (window.location.hash = 'new')}>
          + New request
        </button>
      )}
      <nav className="tabs">
        {tabs.map((t) => (
          <button key={t.id} className={t.id === current ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}
            {t.count > 0 && <span className="badge">{t.count}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
