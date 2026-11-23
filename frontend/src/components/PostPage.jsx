import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, BookOpen } from 'lucide-react';
import { api, pick } from '../lib/api';
import { Empty } from './PaperTable';
import { PageTitle, useSeo } from './Pages';

const INFO_KEYS = ['important_dates', 'application_fee', 'age_limit', 'vacancy', 'eligibility'];

export function PostPage({ data, lang, t }) {
  const { id } = useParams();
  const [post, setPost] = useState(undefined);
  useEffect(() => { api.get(`/posts/${id}`).then((r) => setPost(r.data)).catch(() => setPost(null)); }, [id]);
  useSeo(post ? `${post.title} – ExPYQ` : 'ExPYQ', (post?.short_info || post?.details || '').slice(0, 160));
  if (post === undefined) return <section className="content"><p className="muted">Loading…</p></section>;
  if (!post) return <section className="content"><Empty title="Post not found" /></section>;
  const section = data.sections.find((s) => s.id === post.section_id);
  const exam = data.exams.find((e) => e.id === post.exam_id);
  const info = INFO_KEYS.filter((k) => post[k]?.trim());
  return <section className="content post-page">
    <Link className="back" to={section ? `/section/${section.id}` : '/'} data-testid="back-to-section"><ArrowLeft size={16} />{section ? pick(lang, section, 'name') : t.back}</Link>
    <header className="exam-hero" data-testid="post-details">
      <p className="eyebrow">{section ? pick(lang, section, 'name') : ''} · {t.updated} {post.updated_at.slice(0, 10)}</p>
      <h1>{pick(lang, post, 'title')}</h1>
      {post.short_info && <p className="post-short" data-testid="post-short-info">{post.short_info}</p>}
      {post.details && <div className="about-block" data-testid="post-details-text">{post.details}</div>}
    </header>
    {info.length > 0 && <div className="info-grid">{info.map((k) => <div className="info-box" key={k} data-testid={`post-info-${k}`}><h3>{t[k]}</h3><div>{post[k]}</div></div>)}</div>}
    <div className="links-table" data-testid="post-links-table">
      <div className="links-head">{t.importantLinks}</div>
      {post.links.map((l, i) => <div className="links-row" key={i}><span>{l.label}</span><a href={l.url} target="_blank" rel="noreferrer" data-testid={`post-link-${i}`}>{t.clickHere}<ExternalLink size={13} /></a></div>)}
      {exam && <div className="links-row"><span>{pick(lang, exam, 'name')} {t.prevPapers}</span><Link to={`/exam/${exam.id}`} data-testid="post-link-papers">{t.clickHere}<BookOpen size={13} /></Link></div>}
      {post.links.length === 0 && !exam && <p className="cat-box-empty">—</p>}
    </div>
  </section>;
}

export function SectionPage({ data, lang, t }) {
  const { id } = useParams();
  const section = data.sections.find((s) => s.id === id);
  const posts = data.posts.filter((p) => p.section_id === id);
  useSeo(`${section?.name || 'Section'} – ExPYQ`, `${section?.name || ''}: ${posts.slice(0, 5).map((p) => p.title).join(', ')}`.slice(0, 160));
  if (!section) return <section className="content"><Empty title="Section not found" /></section>;
  return <section className="content">
    <Link className="back" to="/" data-testid="back-to-home"><ArrowLeft size={16} />{t.home}</Link>
    <PageTitle eyebrow={t.library} title={pick(lang, section, 'name')} sub={`${posts.length}`} />
    {posts.length === 0 ? <Empty title={t.noPosts} /> : <div className="exam-list">{posts.map((p) => <Link to={`/post/${p.id}`} className="exam-card" key={p.id} data-testid={`section-post-${p.id}`}><div><strong>{pick(lang, p, 'title')}</strong><p>{p.short_info}</p></div><span className="exam-count">{p.updated_at.slice(0, 10)}</span><span className="exam-go">→</span></Link>)}</div>}
  </section>;
}
