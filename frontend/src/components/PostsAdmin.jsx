import { useState } from 'react';
import { Plus, Trash2, Pencil, FolderOpen } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorText } from '../lib/api';
import { PostEditor } from './PostEditor';

export function PostsAdmin({ data, refresh }) {
  const [sel, setSel] = useState(null);
  const [secForm, setSecForm] = useState(null);
  const saveSection = async (e) => {
    e.preventDefault();
    try {
      const body = { ...secForm, order: Number(secForm.order) || 0 };
      if (secForm.id) await api.put(`/sections/${secForm.id}`, body); else await api.post('/sections', body);
      toast.success('Column saved'); setSecForm(null); refresh();
    } catch (err) { toast.error(errorText(err)); }
  };
  const removeSection = async (s) => {
    if (!window.confirm(`Delete column "${s.name}" and all its posts?`)) return;
    try { await api.delete(`/sections/${s.id}`); toast.success('Column deleted'); setSel(null); refresh(); } catch (err) { toast.error(errorText(err)); }
  };

  return <div className="admin-grid">
    <aside className="admin-side" data-testid="posts-tree">
      <button className="side-add" onClick={() => setSecForm({ name: '', name_hi: '', order: data.sections.length })} data-testid="add-section-button"><Plus size={15} />Add column</button>
      {data.sections.map((s) => <div className="tree-cat" key={s.id}>
        <div className="tree-cat-head"><FolderOpen size={14} /><strong>{s.name}</strong>
          <button title="Edit" onClick={() => setSecForm(s)} data-testid={`edit-section-${s.id}`}><Pencil size={13} /></button>
          <button title="Delete" onClick={() => removeSection(s)} data-testid={`delete-section-${s.id}`}><Trash2 size={13} /></button></div>
        {data.posts.filter((p) => p.section_id === s.id).map((p) => <button key={p.id} className={`tree-exam ${sel?.id === p.id ? 'on' : ''}`} onClick={() => setSel({ id: p.id })} data-testid={`admin-post-${p.id}`}>{p.title}</button>)}
        <button className="tree-add" onClick={() => setSel({ sectionId: s.id })} data-testid={`add-post-${s.id}`}><Plus size={13} />Add post</button>
      </div>)}
    </aside>
    <div className="admin-main">
      {sel ? <PostEditor key={sel.id || `new-${sel.sectionId}`} postId={sel.id} sectionId={sel.sectionId} data={data} refresh={refresh} onSelect={(id) => setSel(id ? { id } : null)} />
        : <div className="admin-hint" data-testid="posts-hint"><h3>Jobs, Results & Admit Cards</h3><p>Each column on the home page is listed on the left. Click “Add post” to publish a job, result or admit card with full details, apply link, official notification, official website and any other links. Use “Add column” to create a new column such as Answer Key or Syllabus.</p></div>}
    </div>
    {secForm && <div className="modal-backdrop"><form className="modal" onSubmit={saveSection} data-testid="section-form">
      <button type="button" className="modal-close" onClick={() => setSecForm(null)} data-testid="close-section-modal">×</button>
      <p className="eyebrow">HOME PAGE COLUMN</p><h3>{secForm.id ? 'Edit column' : 'Add column'}</h3>
      <input required placeholder="Name e.g. Answer Key" value={secForm.name} onChange={(e) => setSecForm({ ...secForm, name: e.target.value })} data-testid="section-name-input" />
      <input placeholder="Hindi name" value={secForm.name_hi} onChange={(e) => setSecForm({ ...secForm, name_hi: e.target.value })} data-testid="section-name-hi-input" />
      <label className="field-label">Position (0 = first)<input type="number" value={secForm.order} onChange={(e) => setSecForm({ ...secForm, order: e.target.value })} data-testid="section-order-input" /></label>
      <button className="submit" data-testid="submit-section">Save</button>
    </form></div>}
  </div>;
}
