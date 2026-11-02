import { useState } from 'react';
import { Lock } from 'lucide-react';
import { api, errorText } from '../lib/api';

export function AdminLogin({ onLogin }) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const { data } = await api.post('/auth/login', form);
      localStorage.setItem('admin-token', data.token);
      onLogin(data.user);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return <section className="content"><form className="login-card" onSubmit={submit} data-testid="admin-login-form">
    <span className="login-icon"><Lock size={20} /></span>
    <p className="eyebrow">ADMIN ACCESS</p><h2>Sign in to manage papers</h2>
    <label className="field-label">Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} data-testid="admin-email-input" /></label>
    <label className="field-label">Password<input required type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} data-testid="admin-password-input" /></label>
    {error && <div className="form-error" role="alert" data-testid="admin-login-error">{error}</div>}
    <button className="submit" disabled={busy} data-testid="admin-login-submit">{busy ? 'Signing in…' : 'Sign in'}</button>
  </form></section>;
}
