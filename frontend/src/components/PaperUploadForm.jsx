import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorText } from '../lib/api';

const blank = { title: '', year: '', subject: 'General', language: 'English', about: '', drive_url: '' };

export function PaperUploadForm({ examId, refresh }) {
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.drive_url.trim() && !file) return toast.error('Paste a Google Drive link or choose a PDF file');
    if (file && file.type && file.type !== 'application/pdf') return toast.error('Only PDF files are allowed');
    setBusy(true);
    const fd = new FormData();
    Object.entries({ ...form, exam_id: examId }).forEach(([k, v]) => fd.append(k, v));
    if (file && !form.drive_url.trim()) fd.append('file', file);
    try {
      await api.post('/papers', fd);
      toast.success(`${form.title} (${form.year}) uploaded`);
      setForm({ ...blank, subject: form.subject, language: form.language, year: form.year ? String(Number(form.year) - 1) : '' });
      setFile(null); if (fileRef.current) fileRef.current.value = ''; refresh();
    } catch (err) { toast.error(errorText(err)); } finally { setBusy(false); }
  };

  return <form className="panel upload-panel" onSubmit={submit} data-testid="paper-upload-form">
    <div className="panel-head"><h3>Add a paper</h3><span className="muted">Add as many years as you like — the form stays open after each upload.</span></div>
    <div className="two"><input required placeholder="Paper title e.g. SSC CGL Tier 1 – Shift 1" value={form.title} onChange={set('title')} data-testid="paper-title-input" />
      <input required type="number" min="1950" max="2100" placeholder="Year e.g. 2024" value={form.year} onChange={set('year')} data-testid="paper-year-input" /></div>
    <div className="two"><input placeholder="Subject" value={form.subject} onChange={set('subject')} data-testid="paper-subject-input" />
      <select value={form.language} onChange={set('language')} data-testid="paper-language-select"><option>English</option><option>Hindi</option><option>Bilingual</option></select></div>
    <label className="field-label">About this paper (shown to students, helps SEO)<textarea rows={3} placeholder="Exam date, shift, total questions, marks, duration..." value={form.about} onChange={set('about')} data-testid="paper-about-input" /></label>
    <label className="field-label">Google Drive link of the PDF (set sharing to “Anyone with the link”)<input type="url" placeholder="https://drive.google.com/file/d/.../view" value={form.drive_url} onChange={set('drive_url')} data-testid="paper-drive-input" /></label>
    <label className="file-drop" data-testid="paper-file-label"><Upload size={18} /><span>{file ? `${file.name} · ${(file.size / 1048576).toFixed(1)} MB` : 'Or upload a PDF file instead (optional)'}</span>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files[0] || null)} data-testid="paper-file-input" /></label>
    <button className="submit" disabled={busy} data-testid="upload-paper-button">{busy ? 'Saving…' : 'Add paper'}</button>
  </form>;
}
