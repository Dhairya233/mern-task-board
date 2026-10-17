import { useState } from 'react';
import { api, setToken } from './api.js';

export default function AuthForm({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const { token, user } = await api(`/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', body: { email, password } });
      setToken(token);
      onLogin(user);
    } catch (err) {
      setError(err.status === 401 ? 'Wrong email or password.' : err.status === 409 ? 'That email is already registered.' : err.status === 400 ? 'Check your email and use at least 8 characters for the password.' : 'Something went wrong. Try again.');
    }
  }

  return (
    <form onSubmit={submit} className="card">
      <h1>Task Board</h1>
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit">{mode === 'login' ? 'Log in' : 'Create account'}</button>
      <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
      </button>
    </form>
  );
}
