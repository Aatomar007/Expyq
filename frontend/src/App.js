import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation } from 'react-router-dom';
import { Bookmark, BookOpen, Languages } from 'lucide-react';
import { Toaster } from 'sonner';
import './App.css';
import './table.css';
import './pages.css';
import { api } from './lib/api';
import { copy } from './lib/i18n';
import { Home, CategoryPage, ExamPage, SavedPage } from './components/Pages';

const AdminRoute = lazy(() => import('./components/AdminRoute'));
const PostPage = lazy(() => import('./components/PostPage').then((m) => ({ default: m.PostPage })));
const SectionPage = lazy(() => import('./components/PostPage').then((m) => ({ default: m.SectionPage })));



function DynamicCanonical() {
  const location = useLocation();

  useEffect(() => {
    const path = location.pathname.replace(/\/+$/, '') || '/';

    const noIndexPaths = ['/saved', '/admin'];

    let canonical = document.querySelector(
      'link[rel="canonical"]'
    );

    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }

    const robots = document.querySelector(
      'meta[name="robots"]'
    );

    if (noIndexPaths.includes(path)) {
      if (robots) {
        robots.setAttribute('content', 'noindex, follow');
      } else {
        const meta = document.createElement('meta');
        meta.name = 'robots';
        meta.content = 'noindex, follow';
        document.head.appendChild(meta);
      }

      canonical.removeAttribute('href');
      return;
    }

    if (robots) {
      robots.remove();
    }

    canonical.setAttribute(
      'href',
      `https://www.expyq.in${path}`
    );

  }, [location.pathname]);

  return null;
}


const CACHE_KEY = 'expyq-cache-v1';
const EMPTY = { categories: [], exams: [], papers: [], sections: [], posts: [], settings: {} };
const readCache = () => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(CACHE_KEY)) }; } catch { return EMPTY; } };


// Reuse an ongoing bootstrap request instead of starting another one
let bootstrapPromise = null;

function getBootstrapData() {
  if (!bootstrapPromise) {
    bootstrapPromise = api
      .get('/bootstrap')
      .then((response) => response.data)
      .finally(() => {
        bootstrapPromise = null;
      });
  }

  return bootstrapPromise;
}

function Header({ t, lang, setLang, savedCount }) {
  return <header className="topbar">
    <Link className="brand" to="/" data-testid="brand-home"><span className="brand-mark">E</span><span>Ex<span>PYQ</span><small>OFFICIAL PAPER LIBRARY</small></span></Link>
    <nav>
      <NavLink end to="/" data-testid="nav-library"><BookOpen size={16} /><span className="nav-label">{t.home}</span></NavLink>
      <NavLink to="/saved" data-testid="nav-saved"><Bookmark size={16} /><span className="nav-label">{t.saved}</span><b>{savedCount}</b></NavLink>
      <button className="lang" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} data-testid="language-toggle"><Languages size={16} />{lang === 'en' ? 'हिंदी' : 'EN'}</button>
    </nav>
  </header>;
}

export default function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('lang') || 'en');
  const [data, setData] = useState(readCache);
  const [saved, setSaved] = useState(() => {
  try {
    const value = JSON.parse(localStorage.getItem('saved-papers') || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
});
  const t = copy[lang];
  
const refresh = useCallback(async () => {
  const d = await getBootstrapData();

  setData(d);

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  } catch (error) {
    console.warn('Unable to save website cache:', error);
  }

  setSaved((s) =>
    s.map((x) => d.papers.find((y) => y.id === x.id) || x)
  );

  return d;
}, []);

  useEffect(() => { refresh().catch(console.error); }, [refresh]);
  useEffect(() => localStorage.setItem('saved-papers', JSON.stringify(saved)), [saved]);
  useEffect(() => { localStorage.setItem('lang', lang); document.documentElement.lang = lang; }, [lang]);
  const toggleSave = (p) => setSaved((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]));
  const props = { data, lang, t, saved, toggleSave };

  return <BrowserRouter>
  <DynamicCanonical />
  <div className="shell">
    <Header t={t} lang={lang} setLang={setLang} savedCount={saved.length} />
    <main><Suspense fallback={<section className="content"><p className="muted">Loading…</p></section>}><Routes>
      <Route path="/" element={<Home {...props} />} />
      <Route path="/category/:id" element={<CategoryPage {...props} />} />
      <Route path="/exam/:id" element={<ExamPage {...props} />} />
      <Route path="/post/:id" element={<PostPage {...props} />} />
      <Route path="/section/:id" element={<SectionPage {...props} />} />
      <Route path="/saved" element={<SavedPage {...props} />} />
      <Route path="/admin" element={<AdminRoute data={data} refresh={refresh} />} />
    </Routes></Suspense></main>
    <footer>Built for focused preparation <span>•</span> Official papers, clearer revision <Link to="/admin" className="footer-admin" data-testid="nav-admin">admin</Link></footer>
    <Toaster position="top-right" richColors />
  </div></BrowserRouter>;
}
