import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { AdminLogin } from './AdminLogin';
import { AdminPanel } from './AdminPanel';

export default function AdminRoute({ data, refresh }) {
  const [user, setUser] = useState(null);
  useEffect(() => {
    if (!localStorage.getItem('admin-token')) return setUser(false);
    api.get('/auth/me').then((r) => setUser(r.data)).catch(() => { localStorage.removeItem('admin-token'); setUser(false); });
  }, []);
  const logout = () => { localStorage.removeItem('admin-token'); setUser(false); };
  if (user === null) return <section className="content"><p className="muted">Checking session…</p></section>;
  return user ? <AdminPanel data={data} refresh={refresh} onLogout={logout} /> : <AdminLogin onLogin={setUser} />;
}
