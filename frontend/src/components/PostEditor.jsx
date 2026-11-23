import { useEffect, useState } from 'react';
import { Plus, Trash2, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorText } from '../lib/api';

const DEFAULT_LINKS = [{ label: 'Apply Online', url: '' }, { label: 'Download Official Notification', url: '' }, { label: 'Official Website', url: '' }];
const EMPTY = { title: '', title_hi: '', short_info: '', details: '', important_dates: '', application_fee: '', age_limit: '', vacancy: '', eligibility: '', exam_id: '', highlight: false };
const BOXES = [['important_dates', 'Important dates'], ['application_fee', 'Application fee'], ['age_limit', 'Age limit'], ['vacancy', 'Vacancy details'], ['eligibility', 'Eligibility']];

export function PostEditor({ postId, sectionId, data, refresh, onSelect }) {
  const [form, setForm] = useState(postId ? null : { ...EMPTY, section_id: sectionId, links: DEFAULT_LINKS });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (postId) api.get(`/posts/${postId}`).then((r) => setForm(r.data)).catch((e) => toast.error(errorText(e))); }, [postId]);
  if (!form) return <p className="muted">Loading…</p>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setLink = (i, k, v) => setForm({ ...form, links: form.links.map((l, j) => (j === i ? { ...l, [k]: v } : l)) });

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const { data: saved } = postId ? await api.put(`/posts/${postId}`, form) : await api.post('/posts', form);
      toast.success('Saved'); await refresh(); onSelect(saved.id);
    } catch (err) { toast.error(errorText(err)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${form.title}"?`)) return;
    try { await api.delete(`/posts/${postId}`); toast.success('Deleted'); onSelect(null); refresh(); } catch (err) { toast.error(errorText(err)); }
  };

  return <form className="panel" onSubmit={save} data-testid="post-form">
    <div className="panel-head"><h3>{postId ? 'Edit post' : 'New post'}</h3>{postId && <button type="button" className="danger-link" onClick={remove} data-testid="delete-post-button"><Trash2 size={14} />Delete</button>}</div>
    <div className="two"><select value={form.section_id} onChange={set('section_id')} data-testid="post-section-select">{data.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <select value={form.exam_id} onChange={set('exam_id')} data-testid="post-exam-select"><option value="">Link previous papers of… (optional)</option>{data.exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
    <div className="two"><input required placeholder="Title e.g. SSC CGL 2026 Online Form (14582 Posts)" value={form.title} onChange={set('title')} data-testid="post-title-input" /><input placeholder="Hindi title" value={form.title_hi} onChange={set('title_hi')} data-testid="post-title-hi-input" /></div>
    <label className="field-label">Short information<textarea rows={2} value={form.short_info} onChange={set('short_info')} data-testid="post-short-input" /></label>
    <label className="field-label">Full details (shown at the top of the page)<textarea rows={6} value={form.details} onChange={set('details')} data-testid="post-details-input" /></label>
    <div className="two">{BOXES.map(([k, label]) => <label className="field-label" key={k}>{label}<textarea rows={3} value={form[k]} onChange={set(k)} data-testid={`post-${k}-input`} /></label>)}</div>
    <div className="link-editor" data-testid="post-links-editor"><label className="check-row"><input type="checkbox" checked={!!form.highlight} onChange={(e) => setForm({ ...form, highlight: e.target.checked })} data-testid="post-highlight-checkbox" />Show as a colourful highlight tile at the top of the home page</label><h4>Important links (empty rows are skipped)</h4>
      {form.links.map((l, i) => <div className="link-row" key={i}>
        <input placeholder="Label e.g. Apply Online" value={l.label} onChange={(e) => setLink(i, 'label', e.target.value)} data-testid={`post-link-label-${i}`} />
        <input type="url" placeholder="https://..." value={l.url} onChange={(e) => setLink(i, 'url', e.target.value)} data-testid={`post-link-url-${i}`} />
        <button type="button" onClick={() => setForm({ ...form, links: form.links.filter((_, j) => j !== i) })} data-testid={`post-link-remove-${i}`}><X size={14} /></button>
      </div>)}
      <button type="button" className="side-add" onClick={() => setForm({ ...form, links: [...form.links, { label: '', url: '' }] })} data-testid="post-add-link"><Plus size={14} />Add another link</button>
    </div>
    <button className="submit" disabled={busy} data-testid="save-post-button"><Save size={15} />{busy ? 'Saving…' : 'Save post'}</button>
  </form>;
}
