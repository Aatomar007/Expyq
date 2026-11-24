import { useState, useEffect } from 'react';
import { Plus, Trash2, LogOut, Pencil, FolderOpen } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorText } from '../lib/api';
import { PageTitle } from './Pages';
import { ExamManager } from './ExamManager';
import { PostsAdmin } from './PostsAdmin';


function SettingsForm({ settings, refresh }) {
  const [form, setForm] = useState({
    whatsapp_url: settings?.whatsapp_url || '',
    telegram_url: settings?.telegram_url || ''
  });

  const [driveConnected, setDriveConnected] = useState(false);
  const [driveLoading, setDriveLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);

  const checkDrive = async () => {
    setDriveLoading(true);
    try {
      const { data } = await api.get('/google-drive/status');
      setDriveConnected(data.connected);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setDriveLoading(false);
    }
  };

  useEffect(() => {
    checkDrive();
  }, []);

  const connectDrive = async () => {
    setConnecting(true);
    try {
      const { data } = await api.get('/google-drive/connect');

      if (!data.auth_url) {
        throw new Error('Google authorization URL not received');
      }

      window.location.assign(data.auth_url);
    } catch (err) {
      toast.error(errorText(err));
      setConnecting(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      await api.put('/settings', form);
      toast.success('Settings saved');
      refresh();
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return <>
    <div className="panel" style={{ maxWidth: 640, marginBottom: 20 }}>
      <div className="panel-head">
        <h3>Google Drive Integration</h3>
      </div>

      <p className="muted">
        Automatically upload PDF papers to your connected Google Drive.
      </p>

      <p>
        Status: {
          driveLoading
            ? 'Checking...'
            : driveConnected
              ? 'Connected'
              : 'Not connected'
        }
      </p>

      <div className="row-btns">
        <button
          type="button"
          className="submit"
          onClick={connectDrive}
          disabled={connecting || driveLoading}
        >
          {connecting
            ? 'Connecting...'
            : driveConnected
              ? 'Reconnect Google Drive'
              : 'Connect Google Drive'}
        </button>

        <button
          type="button"
          className="ghost-btn"
          onClick={checkDrive}
          disabled={driveLoading}
        >
          Refresh status
        </button>
      </div>
    </div>

    <form
      className="panel"
      onSubmit={save}
      data-testid="settings-form"
      style={{ maxWidth: 640 }}
    >
      <div className="panel-head">
        <h3>Join buttons on top of home page</h3>
      </div>

      <p className="muted">
        Leave a box empty to hide that button.
      </p>

      <label className="field-label">
        WhatsApp channel / group link
        <input
          type="url"
          placeholder="https://whatsapp.com/channel/..."
          value={form.whatsapp_url}
          onChange={(e) =>
            setForm({ ...form, whatsapp_url: e.target.value })
          }
        />
      </label>

      <label className="field-label">
        Telegram channel link
        <input
          type="url"
          placeholder="https://t.me/..."
          value={form.telegram_url}
          onChange={(e) =>
            setForm({ ...form, telegram_url: e.target.value })
          }
        />
      </label>

      <button className="submit">Save</button>
    </form>
  </>;
}


export function AdminPanel({ data, refresh, onLogout }) {
  const [tab, setTab] = useState('posts');
  return <section className="content admin">
    <div className="admin-top"><PageTitle eyebrow="CONTROL ROOM" title="Manage website" sub={`${data.posts.length} posts · ${data.exams.length} exams · ${data.papers.length} papers`} />
      <button className="ghost-btn" onClick={onLogout} data-testid="admin-logout-button"><LogOut size={15} />Log out</button></div>
    <div className="admin-tabs">
      <button className={tab === 'posts' ? 'on' : ''} onClick={() => setTab('posts')} data-testid="admin-tab-posts">Jobs, Results & Admit Cards</button>
      <button className={tab === 'papers' ? 'on' : ''} onClick={() => setTab('papers')} data-testid="admin-tab-papers">PYQ – Exams & Previous Papers</button>
      <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')} data-testid="admin-tab-settings">Site settings</button>
    </div>
    {tab === 'posts' ? <PostsAdmin data={data} refresh={refresh} /> : tab === 'papers' ? <PapersAdmin data={data} refresh={refresh} /> : <SettingsForm settings={data.settings} refresh={refresh} />}
  </section>;
}

function PapersAdmin({ data, refresh }) {
  const [examId, setExamId] = useState(null);
  const [catForm, setCatForm] = useState(null);
  const exam = data.exams.find((e) => e.id === examId);
  const newExam = (category_id) => setExamId({ category_id });

  const saveCategory = async (e) => {
    e.preventDefault();
    try {
      if (catForm.id) await api.put(`/categories/${catForm.id}`, catForm); else await api.post('/categories', catForm);
      toast.success('Category saved'); setCatForm(null); refresh();
    } catch (err) { toast.error(errorText(err)); }
  };
  const removeCategory = async (c) => {
    if (!window.confirm(`Delete "${c.name}" with all its exams and papers?`)) return;
    try { await api.delete(`/categories/${c.id}`); toast.success('Category deleted'); refresh(); } catch (err) { toast.error(errorText(err)); }
  };

  return <>
    <div className="admin-grid">
      <aside className="admin-side" data-testid="admin-tree">
        <button className="side-add" onClick={() => setCatForm({ name: '', name_hi: '', eligibility: '', pinned: false })} data-testid="add-category-button"><Plus size={15} />Add category</button>
        {data.categories.map((c) => <div className="tree-cat" key={c.id}>
          <div className="tree-cat-head"><FolderOpen size={14} /><strong>{c.name}{c.pinned && <em className="pin-tag">TOP</em>}</strong>
            <button title="Edit" onClick={() => setCatForm(c)} data-testid={`edit-category-${c.id}`}><Pencil size={13} /></button>
            <button title="Delete" onClick={() => removeCategory(c)} data-testid={`delete-category-${c.id}`}><Trash2 size={13} /></button></div>
          {data.exams.filter((e) => e.category_id === c.id).map((e) => <button key={e.id} className={`tree-exam ${examId === e.id ? 'on' : ''}`} onClick={() => setExamId(e.id)} data-testid={`admin-exam-${e.id}`}>{e.name}<span>{data.papers.filter((p) => p.exam_id === e.id).length}</span></button>)}
          <button className="tree-add" onClick={() => newExam(c.id)} data-testid={`add-exam-${c.id}`}><Plus size={13} />Add exam</button>
        </div>)}
      </aside>
      <div className="admin-main">
        {examId ? <ExamManager key={exam?.id || `new-${examId?.category_id}`} exam={exam} draft={typeof examId === 'object' ? examId : null} data={data} refresh={refresh} onSelect={setExamId} />
          : <div className="admin-hint" data-testid="admin-hint"><h3>Choose an exam on the left</h3><p>Open an exam to write its details (shown at the top of the exam page) and upload as many year-wise PDF papers as you need. Use “Add exam” under a category to create a new one.</p></div>}
      </div>
    </div>
    {catForm && <div className="modal-backdrop"><form className="modal" onSubmit={saveCategory} data-testid="category-form">
      <button type="button" className="modal-close" onClick={() => setCatForm(null)} data-testid="close-modal">×</button>
      <p className="eyebrow">{catForm.id ? 'EDIT' : 'NEW'} CATEGORY</p><h3>{catForm.id ? 'Edit category' : 'Add category'}</h3>
      <input required placeholder="Name (English)" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} data-testid="category-name-input" />
      <input placeholder="Name (Hindi)" value={catForm.name_hi} onChange={(e) => setCatForm({ ...catForm, name_hi: e.target.value })} data-testid="category-name-hi-input" />
      <input placeholder="Eligibility e.g. Graduation" value={catForm.eligibility} onChange={(e) => setCatForm({ ...catForm, eligibility: e.target.value })} data-testid="category-eligibility-input" />
      <label className="check-row"><input type="checkbox" checked={!!catForm.pinned} onChange={(e) => setCatForm({ ...catForm, pinned: e.target.checked })} data-testid="category-pinned-checkbox" />Always show on top of home page</label>
      <button className="submit" data-testid="submit-category">Save</button>
    </form></div>}
  </>;
}
