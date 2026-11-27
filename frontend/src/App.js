
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  useRef
} from 'react';

import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation
} from 'react-router-dom';

import {
  Bookmark,
  BookOpen,
  Languages
} from 'lucide-react';

import { Toaster } from 'sonner';

import './App.css';
import './table.css';
import './pages.css';

import { api } from './lib/api';
import { copy } from './lib/i18n';

import {
  Home,
  CategoryPage,
  ExamPage,
  SavedPage
} from './components/Pages';

const AdminRoute = lazy(
  () => import('./components/AdminRoute')
);

const PostPage = lazy(
  () =>
    import('./components/PostPage').then((module) => ({
      default: module.PostPage
    }))
);

const SectionPage = lazy(
  () =>
    import('./components/PostPage').then((module) => ({
      default: module.SectionPage
    }))
);

// --------------------------------------------------
// Canonical URL and robots metadata
// --------------------------------------------------

function DynamicCanonical() {
  const location = useLocation();

  useEffect(() => {
    const path =
      location.pathname.replace(/\/+$/, '') || '/';

    const noIndexPaths = [
      '/saved',
      '/admin'
    ];

    let canonical = document.querySelector(
      'link[rel="canonical"]'
    );

    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }

    let robots = document.querySelector(
      'meta[name="robots"]'
    );

    if (noIndexPaths.includes(path)) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }

      robots.setAttribute(
        'content',
        'noindex, follow'
      );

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

// --------------------------------------------------
// Website cache
// --------------------------------------------------

const CACHE_KEY = 'expyq-cache-v1';

const EMPTY = {
  categories: [],
  exams: [],
  papers: [],
  sections: [],
  posts: [],
  settings: {}
};

const readCache = () => {
  try {
    const cached = JSON.parse(
      localStorage.getItem(CACHE_KEY) || 'null'
    );

    return cached
      ? { ...EMPTY, ...cached }
      : EMPTY;
  } catch {
    return EMPTY;
  }
};

// --------------------------------------------------
// Prevent duplicate Bootstrap requests
// --------------------------------------------------

let bootstrapPromise = null;

function getBootstrapData() {
  if (!bootstrapPromise) {
    bootstrapPromise = api
      .get('/bootstrap')
      .then((response) => ({
        ...EMPTY,
        ...response.data
      }))
      .finally(() => {
        bootstrapPromise = null;
      });
  }

  return bootstrapPromise;
}

// --------------------------------------------------
// Header
// --------------------------------------------------

function Header({
  t,
  lang,
  setLang,
  savedCount
}) {
  return (
    <header className="topbar">
      <Link
        className="brand"
        to="/"
        data-testid="brand-home"
      >
        <span className="brand-mark">E</span>

        <span>
          Ex<span>PYQ</span>
          <small>OFFICIAL PAPER LIBRARY</small>
        </span>
      </Link>

      <nav>
        <NavLink
          end
          to="/"
          data-testid="nav-library"
        >
          <BookOpen size={16} />
          <span className="nav-label">
            {t.home}
          </span>
        </NavLink>

        <NavLink
          to="/saved"
          data-testid="nav-saved"
        >
          <Bookmark size={16} />
          <span className="nav-label">
            {t.saved}
          </span>
          <b>{savedCount}</b>
        </NavLink>

        <button
          className="lang"
          onClick={() =>
            setLang(lang === 'en' ? 'hi' : 'en')
          }
          data-testid="language-toggle"
          type="button"
          aria-label="Change language"
        >
          <Languages size={16} />
          {lang === 'en' ? 'हिंदी' : 'EN'}
        </button>
      </nav>
    </header>
  );
}

// --------------------------------------------------
// Main application
// --------------------------------------------------

export default function App() {
  const [lang, setLang] = useState(
    () => localStorage.getItem('lang') || 'en'
  );

  const [data, setData] = useState(readCache);
  const dataRef = useRef(data);

useEffect(() => {
  dataRef.current = data;
}, [data]);

  const [saved, setSaved] = useState(() => {
    try {
      const value = JSON.parse(
        localStorage.getItem('saved-papers') || '[]'
      );

      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  });

  // Pre-render readiness state
  const [dataLoaded, setDataLoaded] = useState(false);

  const [loadingError, setLoadingError] = useState(false);

  const t = copy[lang] || copy.en;

  // ------------------------------------------------
  // Bootstrap refresh
  // ------------------------------------------------

  const refresh = useCallback(async () => {
    setLoadingError(false);

    try {
      const d = await getBootstrapData();

      setData(d);

      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify(d)
        );
      } catch (error) {
        console.warn(
          'Unable to save website cache:',
          error
        );
      }

      setSaved((previous) =>
        previous.map(
          (item) =>
            d.papers.find(
              (paper) => paper.id === item.id
            ) || item
        )
      );

      setDataLoaded(true);

      return d;
    } catch (error) {
      console.error(
        'Bootstrap data loading failed:',
        error
      );

      setLoadingError(true);

      // Cached data may still allow the website to work.
      if (
        data.categories.length ||
        data.exams.length ||
        data.papers.length
      ) {
        setDataLoaded(true);
      }

      throw error;
    }
  }, [data]);

  // ------------------------------------------------
  // Initial data loading
  // ------------------------------------------------

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // ------------------------------------------------
  // Pre-render readiness signal
  // ------------------------------------------------

  useEffect(() => {
    if (!dataLoaded) return;

    document.documentElement.dataset.prerenderReady =
      'true';

    return () => {
      delete document.documentElement.dataset
        .prerenderReady;
    };
  }, [dataLoaded]);

  // ------------------------------------------------
  // Saved papers persistence
  // ------------------------------------------------

  useEffect(() => {
    try {
      localStorage.setItem(
        'saved-papers',
        JSON.stringify(saved)
      );
    } catch (error) {
      console.warn(
        'Unable to save saved papers:',
        error
      );
    }
  }, [saved]);

  // ------------------------------------------------
  // Language persistence
  // ------------------------------------------------

  useEffect(() => {
    try {
      localStorage.setItem('lang', lang);
    } catch (error) {
      console.warn(
        'Unable to save language:',
        error
      );
    }

    document.documentElement.lang = lang;
  }, [lang]);

  // ------------------------------------------------
  // Toggle saved papers
  // ------------------------------------------------

  const toggleSave = useCallback((paper) => {
    setSaved((previous) =>
      previous.some(
        (item) => item.id === paper.id
      )
        ? previous.filter(
            (item) => item.id !== paper.id
          )
        : [...previous, paper]
    );
  }, []);

  const props = {
    data,
    lang,
    t,
    saved,
    toggleSave
  };

  // ------------------------------------------------
  // Routes
  // ------------------------------------------------

  return (
    <BrowserRouter>
      <DynamicCanonical />

      <div className="shell">
        <Header
          t={t}
          lang={lang}
          setLang={setLang}
          savedCount={saved.length}
        />

        <main>
          <Suspense
            fallback={
              <section className="content">
                <p className="muted">
                  Loading…
                </p>
              </section>
            }
          >
            <Routes>
              <Route
                path="/"
                element={<Home {...props} />}
              />

              <Route
                path="/category/:id"
                element={<CategoryPage {...props} />}
              />

              <Route
                path="/exam/:id"
                element={<ExamPage {...props} />}
              />

              <Route
                path="/post/:id"
                element={<PostPage {...props} />}
              />

              <Route
                path="/section/:id"
                element={<SectionPage {...props} />}
              />

              <Route
                path="/saved"
                element={<SavedPage {...props} />}
              />

              <Route
                path="/admin"
                element={
                  <AdminRoute
                    data={data}
                    refresh={refresh}
                  />
                }
              />
            </Routes>
          </Suspense>
        </main>

        <footer>
          Built for focused preparation
          <span>•</span>
          Official papers, clearer revision

          <Link
            to="/admin"
            className="footer-admin"
            data-testid="nav-admin"
          >
            admin
          </Link>
        </footer>

        <Toaster
          position="top-right"
          richColors
        />
      </div>
    </BrowserRouter>
  );
}
