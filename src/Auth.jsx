import { useState } from 'react';
import { supabase, action } from './supabase.js';

export function SignIn() {
  const [mode, setMode] = useState('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        if (password.length < 8) throw new Error('Choose a password of at least 8 characters.');
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) {
          setNotice('Account created. Open the confirmation link sent to your email, then sign in here.');
          setMode('in');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <div className="brand">
        <img src="/icons/icon-192.png" alt="" />
        <h1>Task Manager</h1>
        <p>Who owes the next action?</p>
      </div>
      <form className="panel" onSubmit={submit}>
        <h2>{mode === 'in' ? 'Sign in' : 'Create your account'}</h2>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        {notice && <p className="notice">{notice}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        <button
          type="button"
          className="btn link"
          onClick={() => {
            setMode(mode === 'in' ? 'up' : 'in');
            setError('');
          }}
        >
          {mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </form>
    </div>
  );
}

export function Register({ teams, onDone }) {
  const [form, setForm] = useState({ full_name: '', mobile: '', post: '', team_id: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await action('register_profile', {
        p_full_name: form.full_name,
        p_mobile: form.mobile.replace(/\D/g, '').slice(-10),
        p_post: form.post,
        p_team_id: form.team_id || null,
      });
      await onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <form className="panel" onSubmit={submit}>
        <h2>Your details</h2>
        <p className="muted">Fill this in once. A founder then approves your access.</p>
        <label>
          Full name
          <input required value={form.full_name} onChange={set('full_name')} />
        </label>
        <label>
          Mobile number
          <input required inputMode="numeric" placeholder="10 digits" value={form.mobile} onChange={set('mobile')} />
        </label>
        <label>
          Post
          <input placeholder="e.g. Content writer" value={form.post} onChange={set('post')} />
        </label>
        <label>
          Team
          <select required value={form.team_id} onChange={set('team_id')}>
            <option value="">Choose your team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Saving…' : 'Submit'}
        </button>
        <button type="button" className="btn link" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </form>
    </div>
  );
}

export function Pending({ profile, onRefresh }) {
  return (
    <div className="gate">
      <div className="panel center">
        <h2>Waiting for approval</h2>
        <p className="muted">
          Thanks, {profile.full_name.split(' ')[0]}. A founder needs to approve your access before you can see tasks.
        </p>
        <button className="btn primary" onClick={onRefresh}>
          Check again
        </button>
        <button className="btn link" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </div>
    </div>
  );
}
