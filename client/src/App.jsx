import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import AuthForm from './AuthForm.jsx';
import TaskList from './TaskList.jsx';
import { LABELS, STATUSES, countByStatus, filterTasks, nextStatus } from './tasks.js';

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('medium');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setTasks(await api('/tasks'));
      setUser((u) => u ?? { loggedIn: true });
    } catch (err) {
      if (err.status === 401) { setToken(null); setUser(null); } else setError('Could not load tasks.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { if (getToken()) load(); }, [load]);

  function logout() {
    setToken(null);
    setUser(null);
    setTasks([]);
    setError('');
  }

  // Runs an API action. An expired or revoked session (401) sends the user back to the login form;
  // any other failure is shown instead of being silently lost.
  async function attempt(action, failureMessage) {
    setError('');
    try {
      await action();
    } catch (err) {
      if (err.status === 401) logout();
      else setError(failureMessage);
    }
  }

  const add = (e) => {
    e.preventDefault();
    if (!title.trim()) return undefined;
    return attempt(async () => {
      const created = await api('/tasks', { method: 'POST', body: { title, priority } });
      setTasks((t) => [created, ...t]);
      setTitle('');
    }, 'Could not add the task.');
  };
  const advance = (task) => attempt(async () => {
    const updated = await api(`/tasks/${task.id}`, { method: 'PATCH', body: { status: nextStatus(task.status) } });
    setTasks((all) => all.map((t) => (t.id === task.id ? updated : t)));
  }, 'Could not update the task.');
  const remove = (task) => attempt(async () => {
    await api(`/tasks/${task.id}`, { method: 'DELETE' });
    setTasks((all) => all.filter((t) => t.id !== task.id));
  }, 'Could not delete the task.');

  if (checking) return <p className="empty">Loading…</p>;
  if (!user) return <AuthForm onLogin={(u) => { setUser(u); load(); }} />;

  const counts = countByStatus(tasks);
  const visible = filterTasks(tasks, { status: filter, search });
  return (
    <main>
      <header>
        <h1>Task Board</h1>
        <button className="link" onClick={logout}>Log out</button>
      </header>
      <p className="summary">{STATUSES.map((s) => `${LABELS[s]}: ${counts[s]}`).join('  ·  ')}</p>
      <form onSubmit={add} className="row">
        <input placeholder="What needs doing?" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New task title" maxLength={120} />
        <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Priority">
          <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
        </select>
        <button type="submit">Add</button>
      </form>
      <div className="row">
        <input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status">
          <option value="all">All</option>
          {STATUSES.map((s) => <option key={s} value={s}>{LABELS[s]}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <TaskList tasks={visible} onAdvance={advance} onDelete={remove} />
    </main>
  );
}
