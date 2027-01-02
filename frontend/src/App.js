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
  useLocation,
  useParams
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
import { AboutPage, ContactPage, PrivacyPolicyPage, TermsPage, DisclaimerPage } from './components/AdSensePages';

import {
  Home,
  CategoryPage,
  ExamPage,
  PaperDetailPage,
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
// SEO URL Resolver
// --------------------------------------------------

function SeoItemRoute(props) {
  const { categorySlug, itemSlug } = useParams();
  const { data } = props;

  const category = data.categories.find(
    (item) =>
      (item.url_slug || item.slug || item.id) === categorySlug
  );

  const exam = category
    ? data.exams.find(
        (item) =>
          item.category_id === category.id &&
          (item.url_slug || item.slug || item.id) === itemSlug
      )
    : null;

  const paper = category
    ? data.papers.find((item) => {
        if ((item.url_slug || item.slug || item.id) !== itemSlug) {
  return false;
}

        return data.exams.some(
          (examItem) =>
            examItem.id === item.exam_id &&
            examItem.category_id === category.id
        );
      })
    : null;

  useEffect(() => {
    let robots = document.querySelector('meta[name="robots"]');
    const dataReady = data.categories.length || data.exams.length || data.papers.length;
    if (!exam && !paper && dataReady) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.setAttribute('content', 'noindex, follow');
      return () => robots?.remove();
    }
    robots?.remove();
  }, [exam, paper, data.categories.length, data.exams.length, data.papers.length]);

  if (exam) {
    return <ExamPage {...props} />;
  }

  if (paper) {
    return <PaperDetailPage {...props} />;
  }

  if (
    !data.categories.length &&
    !data.exams.length &&
    !data.papers.length
  ) {
    return (
      <section className="content">
        <p className="muted">Loading…</p>
      </section>
    );
  }

  return (
    <section className="content">
      <h1>Page not found</h1>
      <p>
        The requested exam or question paper could not be found.
      </p>
      <Link to="/">Go to Homepage</Link>
    </section>
  );
}

// --------------------------------------------------
// Canonical URL and Robots
// --------------------------------------------------

function DynamicCanonical() {
  const location = useLocation();

  useEffect(() => {
    const path = location.pathname || '/';
    const noIndexPaths = ['/saved', '/admin'];
    const isPrivateUtilityPath = noIndexPaths.includes(path);

    const existingCanonical = document.querySelector(
      'link[rel="canonical"]'
    );

    const existingRobots = document.querySelector(
      'meta[name="robots"]'
    );

    if (isPrivateUtilityPath) {
      existingCanonical?.remove();

      let robots = existingRobots;

      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }

      robots.setAttribute('content', 'noindex, follow');
      return;
    }

    let canonical = existingCanonical;

    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }

    canonical.href = `https://www.expyq.in${path}`;

    existingRobots?.remove();
  }, [location.pathname]);

  return null;
}

// --------------------------------------------------
// Website Cache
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
  } catch (error) {
    console.warn('Unable to read website cache:', error);
    return EMPTY;
  }
};

// --------------------------------------------------
// Initial Data
// --------------------------------------------------

function getInitialData() {
  try {
    const prerenderData =
      window.__EXPYQ_PRERENDER_DATA__;

    if (prerenderData) {
      return {
        ...EMPTY,
        ...prerenderData
      };
    }
  } catch (error) {
    console.warn(
      'Pre-render data unavailable:',
      error
    );
  }

  return readCache();
}

// --------------------------------------------------
// Bootstrap Requests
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
          aria-label={lang === 'en' ? 'हिंदी' : 'EN'}
        >
          <Languages size={16} />

          {lang === 'en' ? 'हिंदी' : 'EN'}
        </button>
      </nav>
    </header>
  );
}

// --------------------------------------------------
// Not Found Page
// --------------------------------------------------

function NotFoundPage() {
  return (
    <section className="content">
      <h1>Page not found</h1>

      <p>
        The page you are looking for does not exist.
      </p>

      <Link to="/">
        Go to Homepage
      </Link>
    </section>
  );
}

// --------------------------------------------------
// Main Application
// --------------------------------------------------

export default function App() {
  const [lang, setLang] = useState('en');

  const [data, setData] = useState(getInitialData);

  const dataRef = useRef(data);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const [saved, setSaved] = useState([]);

  const [preferencesReady, setPreferencesReady] =
    useState(false);

  const [dataLoaded, setDataLoaded] = useState(false);

  const [loadingError, setLoadingError] =
    useState(false);

  const t = copy[lang] || copy.en;

  // ------------------------------------------------
  // Load User Preferences
  // ------------------------------------------------

  useEffect(() => {
    try {
      const storedLang = localStorage.getItem('lang');

      if (
        storedLang === 'en' ||
        storedLang === 'hi'
      ) {
        setLang(storedLang);
      }

      const storedSaved = JSON.parse(
        localStorage.getItem('saved-papers') || '[]'
      );

      if (Array.isArray(storedSaved)) {
        setSaved(storedSaved);
      }
    } catch (error) {
      console.warn(
        'Unable to load user preferences:',
        error
      );
    } finally {
      setPreferencesReady(true);
    }
  }, []);

  // ------------------------------------------------
  // Bootstrap Refresh
  // ------------------------------------------------

  const refresh = useCallback(async () => {
    setLoadingError(false);

    try {
      const d = await getBootstrapData();

      // Seed the next page load with the data used to prerender this route.
      if (typeof window !== 'undefined') {
        window.__EXPYQ_PRERENDER_DATA__ = d;
      }

      setData(d);

      dataRef.current = d;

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

      if (
        dataRef.current.categories.length ||
        dataRef.current.exams.length ||
        dataRef.current.papers.length
      ) {
        setDataLoaded(true);
      }

      throw error;
    }
  }, []);

  // ------------------------------------------------
  // Initial Data Loading
  // ------------------------------------------------

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // ------------------------------------------------
  // Pre-render Readiness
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
  // Saved Papers Persistence
  // ------------------------------------------------

  useEffect(() => {
    if (!preferencesReady) return;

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
  }, [saved, preferencesReady]);

  // ------------------------------------------------
  // Language Persistence
  // ------------------------------------------------

  useEffect(() => {
    if (!preferencesReady) return;

    try {
      localStorage.setItem('lang', lang);
    } catch (error) {
      console.warn(
        'Unable to save language:',
        error
      );
    }

    document.documentElement.lang = lang;
  }, [lang, preferencesReady]);

  // ------------------------------------------------
  // Toggle Saved Papers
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

              {/* Old Category URL */}
              <Route
                path="/category/:id"
                element={<CategoryPage {...props} />}
              />

              {/* Old Exam URL */}
              <Route
                path="/exam/:id"
                element={<ExamPage {...props} />}
              />

              {/* New Category URL */}
              <Route
                path="/:categorySlug"
                element={<CategoryPage {...props} />}
              />

              {/* New Exam and Paper URLs */}
              <Route
                path="/:categorySlug/:itemSlug"
                element={<SeoItemRoute {...props} />}
              />

              <Route
                path="/post/:id"
                element={<PostPage {...props} />}
              />

              <Route
                path="/section/:id"
                element={<SectionPage {...props} />}
              />

              <Route path="/about" element={<AboutPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsPage />} />
              <Route path="/disclaimer" element={<DisclaimerPage />} />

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

              <Route
                path="*"
                element={<NotFoundPage />}
              />
            </Routes>
          </Suspense>
        </main>

        <footer className="site-footer">
          <div className="site-footer-inner">
            <div className="footer-top">
              <Link className="footer-logo" to="/">
                <span className="footer-logo-mark" aria-hidden="true">✦</span>
                <span>ExPYQ</span>
              </Link>
              <p>Previous year question papers and exam preparation resources.</p>
              <a className="footer-email" href="mailto:aatomar007@gmail.com">
                <span aria-hidden="true">✉</span>
                aatomar007@gmail.com
              </a>
            </div>
            <section className="footer-section footer-categories" aria-label="Browse exam categories">
              <h2>Browse Exam Categories</h2>
              <div className="footer-category-links">
                {data.categories.map((category) => {
                  const slug = category.url_slug || category.slug || category.id;
                  const categoryName = category.name || category.name_en || category.title || 'Exam category';
                  return (
                    <Link key={category.id || slug} to={`/${slug}`}>
                      {categoryName}
                    </Link>
                  );
                })}
              </div>
            </section>
            <nav className="footer-section footer-info-links" aria-label="Information and policies">
              <h2>Information</h2>
              <div className="footer-policy-links">
                <Link to="/about">About Us</Link>
                <Link to="/contact">Contact Us</Link>
                <Link to="/privacy-policy">Privacy Policy</Link>
                <Link to="/terms-and-conditions">Terms &amp; Conditions</Link>
                <Link to="/disclaimer">Disclaimer</Link>
                <Link to="/admin">Admin Login</Link>
              </div>
            </nav>
          </div>
          <div className="footer-bottom">© {new Date().getFullYear()} ExPYQ. All rights reserved.</div>
        </footer>

        <Toaster
          position="top-right"
          richColors
        />
      </div>
    </BrowserRouter>
  );
}
