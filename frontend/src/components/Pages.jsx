import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Search, LayoutGrid, ArrowLeft, ExternalLink, Building2, Download, BookOpen } from 'lucide-react';
import { PaperTable, Empty } from './PaperTable';
import { pick, fileUrl, canDownload } from '../lib/api';
import { SocialBar, HighlightTiles } from './TopBanners';

const SITE_URL = 'https://www.expyq.in';
const slugOf = (x) => x?.url_slug || x?.slug || x?.id || '';
const categoryPath = (c) => c ? `/${slugOf(c)}/` : '/';
const examPath = (c, e) => c && e ? `/${slugOf(c)}/${slugOf(e)}` : e ? `/exam/${e.id}` : '/';
const matches = (p, q) => [p?.title, p?.subject, p?.about, p?.year].filter(Boolean).join(' ').toLowerCase().includes(q.trim().toLowerCase());

export const PageTitle = ({ eyebrow, title, sub }) => (
  <div className="page-title"><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
);

export function useSeo(title, description) {
  useEffect(() => {
    document.title = title || 'ExPYQ';
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
    meta.content = (description || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  }, [title, description]);
}

function useCanonical(path) {
  useEffect(() => {
    if (!path) return;
    let node = document.querySelector('link[rel="canonical"]');
    if (!node) { node = document.createElement('link'); node.rel = 'canonical'; document.head.appendChild(node); }
    node.href = new URL(path, SITE_URL).href;
  }, [path]);
}

export function useBreadcrumbSchema(items = []) {
  const json = JSON.stringify(items || []);
  useEffect(() => {
    const list = JSON.parse(json);
    const old = document.getElementById('breadcrumb-schema');
    if (!list.length) { old?.remove(); return; }
    const schema = {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: list.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: new URL(x.path, SITE_URL).href }))
    };
    let script = old;
    if (!script) { script = document.createElement('script'); script.id = 'breadcrumb-schema'; script.type = 'application/ld+json'; document.head.appendChild(script); }
    script.textContent = JSON.stringify(schema);
    return () => script.remove();
  }, [json]);
}

function usePaperCounts(papers = []) {
  return useMemo(() => {
    const counts = {};
    papers.forEach((p) => { if (p?.exam_id) counts[p.exam_id] = (counts[p.exam_id] || 0) + 1; });
    return counts;
  }, [papers]);
}

export function Home({ data, lang, t, saved, toggleSave }) {
  const [query, setQuery] = useState('');
  const counts = usePaperCounts(data.papers);
  useSeo(
  'ExPYQ – Previous Year Question Papers & Solutions',
  'Download free previous year question papers and solved PYQs for SSC, UPSC, CTET, UPTET, Teaching, Banking and State exams. Exam-wise PDF resources.'
);
  useCanonical('/');
  const results = useMemo(() => query.trim() ? data.papers.filter((p) => matches(p, query)) : [], [query, data.papers]);
  const examName = (p) => pick(lang, data.exams.find((e) => e.id === p.exam_id), 'name');
  const categories = useMemo(() => [...data.categories].sort((a, b) => (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '')), [data.categories]);
  const pinned = categories.filter((c) => c.pinned);
  const rest = categories.filter((c) => !c.pinned);
  return <>
    <section className="content top-cols"><SocialBar settings={data.settings} t={t} /><HighlightTiles data={data} lang={lang} /></section>
    <section className="hero"><div><p className="eyebrow">{t.pyqSection}</p><h1>{t.heroTitle}</h1><p className="hero-sub">{t.heroSub}</p>
      <div className="hero-search"><Search size={21} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} data-testid="global-search-input" aria-label={t.search} /></div>
    </div></section>
    <section className="content">
      {query.trim() && <div className="search-results" data-testid="search-results"><PageTitle eyebrow={t.results} title={`${results.length} ${t.papers}`} /><PaperTable list={results} t={t} saved={saved} toggleSave={toggleSave} examName={examName} data={data} /></div>}
      <div className="pyq-section" data-testid="pyq-section">
        {pinned.length > 0 && <div className="cat-boxes pinned-boxes" data-testid="pinned-categories">{pinned.map((c) => <CategoryBox key={c.id} c={c} lang={lang} t={t} data={data} paperCounts={counts} pinned />)}</div>}
        <div className="cat-boxes">{rest.map((c) => <CategoryBox key={c.id} c={c} lang={lang} t={t} data={data} paperCounts={counts} />)}</div>
      </div>
    </section>
  </>;
}

function CategoryBox({ c, lang, t, data, paperCounts, pinned }) {
  const exams = useMemo(() => {
    const list = data.exams.filter((e) => e.category_id === c.id);
    if (pinned) list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    return list;
  }, [data.exams, c.id, pinned]);
  return <div className={`cat-box ${pinned ? 'is-pinned' : ''}`} data-testid={`category-box-${c.id}`}>
    <Link to={categoryPath(c)} className="cat-box-head" data-testid={`category-card-${c.id}`}><LayoutGrid size={16} />{pick(lang, c, 'name')}</Link>
    {!exams.length ? <p className="cat-box-empty">{t.noExams}</p> : <ul>{exams.slice(0, 5).map((e) => <li key={e.id}><Link to={examPath(c, e)} data-testid={`home-exam-link-${e.id}`}>{pick(lang, e, 'name')}{!pinned && ` ${t.pyq}`}</Link><span>{paperCounts[e.id] || 0}</span></li>)}</ul>}
    {exams.length > 5 && <Link to={categoryPath(c)} className="cat-box-more" data-testid={`category-see-more-${c.id}`}>{lang === 'hi' ? 'और देखें' : 'See more'} <span aria-hidden="true">→</span></Link>}
    {c.eligibility && <small className="cat-box-foot">{c.eligibility}</small>}
  </div>;
}

export function CategoryPage({ data, lang, t }) {
  const params = useParams();
  const key = params.categorySlug || params.id;
  const cat = data.categories.find((c) => c.id === key || slugOf(c) === key);
  const exams = useMemo(() => data.exams.filter((e) => e.category_id === cat?.id), [data.exams, cat?.id]);
  const counts = usePaperCounts(data.papers);
  const name = pick(lang, cat, 'name') || 'Category';
  const path = cat ? categoryPath(cat) : '/';
  const examNames = exams.map((e) => pick(lang, e, 'name')).filter(Boolean).join(', ');
  const desc = (cat ? `Download ${name} previous year question papers and exam-wise preparation papers${examNames ? ` including ${examNames}` : ''}.` : 'Explore previous year question papers and exam preparation resources on ExPYQ.').slice(0, 160);
  useSeo(`${name} Previous Year Papers PDF – ExPYQ`, desc); useCanonical(path);
  useBreadcrumbSchema(cat ? [{ name: 'Home', path: '/' }, { name, path }] : []);
  if (!cat) return <section className="content"><Empty title="Category not found" /></section>;
  return <section className="content">
    <Link className="back" to="/" data-testid="back-to-home"><ArrowLeft size={16} />{t.back}</Link>
    <PageTitle eyebrow={t.categories} title={name} sub={cat.eligibility} />
    {!exams.length ? <Empty title={t.noExams} /> : <div className="exam-list">{exams.map((e) => {
      const about = pick(lang, e, 'about') || pick(lang, e, 'description') || e.description || '';
      return <Link to={examPath(cat, e)} className="exam-card" key={e.id} data-testid={`exam-card-${e.id}`}>
        <div><strong>{pick(lang, e, 'name')}</strong><p>{about.slice(0, 140)}</p></div>
        <span className="exam-count">{counts[e.id] || 0} {t.papers}</span><span className="exam-go">{t.openExam} →</span>
      </Link>;
    })}</div>}
  </section>;
}

export function ExamPage({ data, lang, t, saved, toggleSave }) {
  const params = useParams(); const navigate = useNavigate();
  const [query, setQuery] = useState(''); const [year, setYear] = useState('');
  const routeCategory = data.categories.find((c) => slugOf(c) === params.categorySlug);
  const exam = data.exams.find((e) => e.id === params.id || (routeCategory && e.category_id === routeCategory.id && slugOf(e) === params.itemSlug));
  const cat = data.categories.find((c) => c.id === exam?.category_id);
  const all = useMemo(() => data.papers.filter((p) => p.exam_id === exam?.id), [data.papers, exam?.id]);
  const years = useMemo(() => [...new Set(all.map((p) => p.year))].filter(Boolean).sort((a, b) => Number(b) - Number(a)), [all]);
  const list = useMemo(() => all.filter((p) => (!year || String(p.year) === String(year)) && matches(p, query)), [all, year, query]);
  const name = pick(lang, exam, 'name') || 'Exam'; const catName = pick(lang, cat, 'name') || 'Category';
  const about = pick(lang, exam, 'about') || ''; const examDescription = pick(lang, exam, 'description') || exam?.description || '';
  const desc = (about || examDescription || `Download ${name} previous year question papers PDF and explore available exam papers on ExPYQ.`).replace(/\s+/g, ' ').trim().slice(0, 160);
  const path = cat && exam ? examPath(cat, exam) : '/';
  useSeo(`${name} Previous Year Question Papers PDF Download – ExPYQ`, desc); useCanonical(path);
  useBreadcrumbSchema(exam ? [{ name: 'Home', path: '/' }, { name: catName, path: categoryPath(cat) }, { name, path }] : []);
  if (!exam) return <section className="content"><Empty title="Exam not found" /></section>;
  return <section className="content">
    <button className="back" onClick={() => navigate(categoryPath(cat))} data-testid="back-to-category"><ArrowLeft size={16} />{cat ? pick(lang, cat, 'name') : t.back}</button>
    <header className="exam-hero" data-testid="exam-details"><p className="eyebrow">{t.aboutExam}</p><h1>{name}</h1>
      <div className="exam-meta">
        {exam.conducting_body && <span data-testid="exam-conducting-body"><Building2 size={15} />{t.conductedBy}: {exam.conducting_body}</span>}
        {exam.official_website && <a href={exam.official_website} target="_blank" rel="noopener noreferrer" data-testid="exam-official-website">{t.officialSite}<ExternalLink size={13} /></a>}
        <span>{all.length} {t.papers}</span>
      </div>
      {about ? <div className="about-block" data-testid="exam-about">{about}</div> : examDescription && <div className="about-block">{examDescription}</div>}
    </header>
    <div className="pyq-head"><h2>{name} — {t.pyq}</h2><div className="pyq-filters">
      <div className="searchline"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={lang === 'hi' ? 'प्रश्नपत्र खोजें' : 'Search papers'} data-testid="paper-search-input" aria-label={lang === 'hi' ? 'प्रश्नपत्र खोजें' : 'Search papers'} /></div>
      <select value={year} onChange={(e) => setYear(e.target.value)} data-testid="year-filter" aria-label={t.allYears}><option value="">{t.allYears}</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
    </div></div>
    <PaperTable list={list} t={t} saved={saved} toggleSave={toggleSave} data={data} />
  </section>;
}

export function PaperDetailPage({ data, lang, t, saved = [], toggleSave }) {
  const { categorySlug, itemSlug } = useParams();
  const category = data.categories.find((c) => slugOf(c) === categorySlug);
  const paper = data.papers.find((p) => slugOf(p) === itemSlug && data.exams.some((e) => e.id === p.exam_id && e.category_id === category?.id));
  const exam = data.exams.find((e) => e.id === paper?.exam_id);
  const title = paper?.title || 'Question Paper';
  const categoryName = pick(lang, category, 'name') || 'Category';
  const examName = pick(lang, exam, 'name') || 'Exam';
  const desc = (paper?.about || `${title} ${paper?.year || ''} question paper PDF. View and download previous year question paper on ExPYQ.`).replace(/\s+/g, ' ').trim().slice(0, 160);
  const path = paper && category ? `/${slugOf(category)}/${slugOf(paper)}` : '/';
  const hasFile = canDownload(paper);
  const isSaved = Boolean(paper && saved.some((p) => p.id === paper.id));
  useSeo(`${title} PDF${paper?.year ? ` – ${paper.year}` : ''} | ExPYQ`, desc); useCanonical(path);
  useBreadcrumbSchema(paper ? [{ name: 'Home', path: '/' }, { name: categoryName, path: categoryPath(category) }, { name: examName, path: examPath(category, exam) }, { name: title, path }] : []);
  if (!paper || !category || !exam) return <section className="content"><Empty title="Question paper not found" /></section>;
  return <section className="content paper-detail-page">
    <Link className="back" to={examPath(category, exam)}><ArrowLeft size={16} />{examName}</Link>
    <header className="exam-hero" data-testid="paper-details">
      <p className="eyebrow">{categoryName} / {examName}</p><h1>{title}</h1>
      <div className="exam-meta">{paper.year && <span>Year: {paper.year}</span>}{paper.subject && <span>Subject: {paper.subject}</span>}{paper.language && <span>Language: {paper.language}</span>}</div>
      {paper.about && <div className="about-block">{paper.about}</div>}
      <div className="paper-detail-actions">
        {hasFile ? <><a className="button primary" href={fileUrl(paper, false)} target="_blank" rel="noopener noreferrer"><BookOpen size={17} />View PDF</a><a className="button" href={fileUrl(paper, true)} target="_blank" rel="noopener noreferrer"><Download size={17} />Download PDF</a></> : <p>PDF is not available for this question paper yet.</p>}
        {toggleSave && <button type="button" className="button" onClick={() => toggleSave(paper)} aria-pressed={isSaved}>{isSaved ? 'Saved' : 'Save paper'}</button>}
      </div>
    </header>
    <div className="paper-detail-related"><h2>More papers from {examName}</h2><PaperTable list={data.papers.filter((p) => p.exam_id === exam.id && p.id !== paper.id).slice(0, 10)} t={t} saved={saved} toggleSave={toggleSave} data={data} /></div>
  </section>;
}

export function SavedPage({ data, lang, t, saved, toggleSave }) {
  const examName = (paper) => pick(lang, data.exams.find((e) => e.id === paper.exam_id), 'name');
  return <section className="content">
    <PageTitle eyebrow={t.saved} title={t.saved} sub={saved.length ? `${saved.length} ${t.papers}` : t.noSaved} />
    {!saved.length ? <Empty title={t.noSaved} /> : <PaperTable list={saved} t={t} saved={saved} toggleSave={toggleSave} examName={examName} data={data} />}
  </section>;
}
