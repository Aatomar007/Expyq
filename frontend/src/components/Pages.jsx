import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Search, LayoutGrid, ArrowLeft, ExternalLink, Building2 } from 'lucide-react';
import { PaperTable, Empty } from './PaperTable';
import { pick } from '../lib/api';
import { HomeColumns } from './HomeColumns';
import { SocialBar, HighlightTiles } from './TopBanners';

export const PageTitle = ({ eyebrow, title, sub }) => <div className="page-title"><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{sub && <p>{sub}</p>}</div>;

const matches = (p, q) => `${p.title} ${p.subject} ${p.about} ${p.year}`.toLowerCase().includes(q.toLowerCase());

export function useSeo(title, description) {
  useEffect(() => {
    document.title = title;
    let m = document.querySelector('meta[name="description"]');
    if (!m) { m = document.createElement('meta'); m.name = 'description'; document.head.appendChild(m); }
    m.content = description;
  }, [title, description]);
}

export function useBreadcrumbSchema(items = []) {
  const json = JSON.stringify(items || []);

  useEffect(() => {
    const breadcrumbItems = JSON.parse(json);

    if (!breadcrumbItems.length) return;

    const schema = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": breadcrumbItems.map((item, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "name": item.name,
        "item": `https://www.expyq.in${item.path}`
      }))
    };

    let script = document.getElementById("breadcrumb-schema");

    if (!script) {
      script = document.createElement("script");
      script.id = "breadcrumb-schema";
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }

    script.textContent = JSON.stringify(schema);

    return () => {
      script.remove();
    };
  }, [json]);
}



export function Home({ data, lang, t, saved, toggleSave }) {
  const [query, setQuery] = useState('');
  useSeo('ExPYQ – Official Previous Year Question Papers PDF', 'Download official previous year question papers PDF of SSC, UPSC, Teaching, Banking, Railways and State exams in Hindi & English.');
  const results = useMemo(() => (query.trim() ? data.papers.filter((p) => matches(p, query)) : []), [query, data.papers]);
  const examName = (p) => pick(lang, data.exams.find((e) => e.id === p.exam_id), 'name');
  const pinned = data.categories.filter((c) => c.pinned);
  const rest = data.categories.filter((c) => !c.pinned);
  return <>
    <section className="content top-cols"><SocialBar settings={data.settings} t={t} /><HighlightTiles data={data} lang={lang} /><HomeColumns data={data} lang={lang} t={t} /></section>
    <section className="hero"><div>
      <p className="eyebrow">{t.pyqSection}</p><h1>{t.heroTitle}</h1><p className="hero-sub">{t.heroSub}</p>
      <div className="hero-search"><Search size={21} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} data-testid="global-search-input" /></div>
    </div></section>
    <section className="content">
      {query.trim() && <div className="search-results" data-testid="search-results"><PageTitle eyebrow={t.results} title={`${results.length} ${t.papers}`} /><PaperTable list={results} t={t} saved={saved} toggleSave={toggleSave} examName={examName} /></div>}
      <div className="pyq-section" data-testid="pyq-section">
        <h2 className="pyq-section-title">{t.pyqSection}</h2>
        <LatestStrip data={data} lang={lang} t={t} />
      {pinned.length > 0 && <div className="cat-boxes pinned-boxes" data-testid="pinned-categories">{pinned.map((c) => <CategoryBox key={c.id} c={c} lang={lang} t={t} data={data} pinned />)}</div>}
      <PageTitle eyebrow={t.browse} title={t.categories} sub={`${rest.length} ${t.categories} · ${data.exams.length} ${t.exams} · ${data.papers.length} ${t.papers}`} />
      <div className="cat-boxes">{rest.map((c) => <CategoryBox key={c.id} c={c} lang={lang} t={t} data={data} />)}</div>
      </div>
    </section>
  </>;
}

const TILE_COLORS = ['#e53935', '#ef6c00', '#d81b9a', '#1a237e', '#7c8a00', '#1e88e5', '#6d0f0f', '#2e7d32'];

function LatestStrip({ data, lang, t }) {
  const latest = [...data.papers].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
  if (!latest.length) return null;
  return <div className="latest-strip" data-testid="latest-papers-strip"><p className="eyebrow">{t.latest}</p><div className="latest-tiles">
    {latest.map((p, i) => <Link key={p.id} to={`/exam/${p.exam_id}`} className="latest-tile" style={{ background: TILE_COLORS[i % TILE_COLORS.length] }} data-testid={`latest-paper-${p.id}`}>
      <strong>{pick(lang, data.exams.find((e) => e.id === p.exam_id), 'name')} {p.year}</strong><span>{p.title}</span></Link>)}
  </div></div>;
}

function CategoryBox({ c, lang, t, data, pinned }) {
  const exams = data.exams.filter((e) => e.category_id === c.id);
  if (pinned) exams.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return <div className={`cat-box ${pinned ? 'is-pinned' : ''}`} data-testid={`category-box-${c.id}`}>
    <Link to={`/category/${c.id}`} className="cat-box-head" data-testid={`category-card-${c.id}`}><LayoutGrid size={16} />{pick(lang, c, 'name')}</Link>
    {exams.length === 0 ? <p className="cat-box-empty">{t.noExams}</p> : <ul>{exams.map((e) => <li key={e.id}><Link to={`/exam/${e.id}`} data-testid={`home-exam-link-${e.id}`}>{pick(lang, e, 'name')}{!pinned && ` ${t.pyq}`}</Link><span>{data.papers.filter((p) => p.exam_id === e.id).length}</span></li>)}</ul>}
    {c.eligibility && <small className="cat-box-foot">{c.eligibility}</small>}
  </div>;
}

export function CategoryPage({ data, lang, t }) {
  const { id } = useParams();
  const cat = data.categories.find((c) => c.id === id);
  const exams = data.exams.filter((e) => e.category_id === id);
  useSeo(`${cat?.name || 'Category'} Previous Year Papers PDF – ExPYQ`, `Download previous year papers of ${exams.map((e) => e.name).join(', ') || cat?.name || ''}.`);
  useBreadcrumbSchema(
  cat
    ? [
        { name: 'Home', path: '/' },
        { name: pick(lang, cat, 'name'), path: `/category/${id}` }
      ]
    : []
);
  if (!cat) return <section className="content"><Empty title="Category not found" /></section>;
  return <section className="content">
    <Link className="back" to="/" data-testid="back-to-home"><ArrowLeft size={16} />{t.back}</Link>
    <PageTitle eyebrow={t.categories} title={pick(lang, cat, 'name')} sub={cat.eligibility} />
    {exams.length === 0 ? <Empty title={t.noExams} /> : <div className="exam-list">{exams.map((e) => {
      const count = data.papers.filter((p) => p.exam_id === e.id).length;
      return <Link to={`/exam/${e.id}`} className="exam-card" key={e.id} data-testid={`exam-card-${e.id}`}><div><strong>{pick(lang, e, 'name')}</strong><p>{(pick(lang, e, 'about') || e.description || '').slice(0, 140)}</p></div><span className="exam-count">{count} {t.papers}</span><span className="exam-go">{t.openExam} →</span></Link>;
    })}</div>}
  </section>;
}

export function ExamPage({ data, lang, t, saved, toggleSave }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');
  const exam = data.exams.find((e) => e.id === id);
  const cat = data.categories.find((c) => c.id === exam?.category_id);
  const all = data.papers.filter((p) => p.exam_id === id);
  const years = [...new Set(all.map((p) => p.year))].sort((a, b) => b - a);
  const list = all.filter((p) => (!year || p.year === Number(year)) && matches(p, query));
  const about = pick(lang, exam, 'about');
  useSeo(`${exam?.name || 'Exam'} Previous Year Question Papers PDF Download – ExPYQ`, (exam?.about || exam?.description || `Download ${exam?.name || ''} previous year question papers PDF.`).slice(0, 160));
 useBreadcrumbSchema(
  exam
    ? [
        { name: 'Home', path: '/' },
        {
          name: pick(lang, cat, 'name') || 'Category',
          path: cat ? `/category/${cat.id}` : '/'
        },
        {
          name: pick(lang, exam, 'name'),
          path: `/exam/${id}`
        }
      ]
    : []
);
  
  if (!exam) return <section className="content"><Empty title="Exam not found" /></section>;
  return <section className="content">
    <button className="back" onClick={() => navigate(cat ? `/category/${cat.id}` : '/')} data-testid="back-to-category"><ArrowLeft size={16} />{cat ? pick(lang, cat, 'name') : t.back}</button>
    <header className="exam-hero" data-testid="exam-details">
      <p className="eyebrow">{t.aboutExam}</p>
      <h1>{pick(lang, exam, 'name')}</h1>
      <div className="exam-meta">
        {exam.conducting_body && <span data-testid="exam-conducting-body"><Building2 size={15} />{t.conductedBy}: {exam.conducting_body}</span>}
        {exam.official_website && <a href={exam.official_website} target="_blank" rel="noreferrer" data-testid="exam-official-website">{t.officialSite}<ExternalLink size={13} /></a>}
        <span>{all.length} {t.papers}</span>
      </div>
      {about ? <div className="about-block" data-testid="exam-about">{about}</div> : exam.description && <div className="about-block">{exam.description}</div>}
    </header>
    <div className="pyq-head"><h2>{pick(lang, exam, 'name')} — {t.pyq}</h2>
      <div className="pyq-filters"><div className="searchline"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={lang === 'hi' ? 'प्रश्नपत्र खोजें' : 'Search papers'} data-testid="paper-search-input" /></div>
        <select value={year} onChange={(e) => setYear(e.target.value)} data-testid="year-filter"><option value="">{t.allYears}</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
    </div>
    <PaperTable list={list} t={t} saved={saved} toggleSave={toggleSave} />
  </section>;
}

export function SavedPage({ data, lang, t, saved, toggleSave }) {
  const examName = (p) => pick(lang, data.exams.find((e) => e.id === p.exam_id), 'name');
  return <section className="content"><PageTitle eyebrow={t.saved} title={t.saved} sub={saved.length ? `${saved.length} ${t.papers}` : t.noSaved} />
    {saved.length === 0 ? <Empty title={t.noSaved} /> : <PaperTable list={saved} t={t} saved={saved} toggleSave={toggleSave} examName={examName} />}</section>;
}
