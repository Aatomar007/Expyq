
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import {
  Bookmark,
  BookmarkCheck,
  Download,
  ExternalLink,
  BookOpen
} from 'lucide-react';

import { fileUrl, canDownload } from '../lib/api';

export const Empty = ({ title, hint }) => (
  <div className="empty" data-testid="empty-state">
    <BookOpen size={28} />
    <strong>{title}</strong>
    {hint && <p>{hint}</p>}
  </div>
);

// Get individual paper SEO URL
function getPaperDetailPath(paper, data) {
  if (!paper || !data) return null;

  const exam = (data.exams || []).find(
    (item) => item.id === paper.exam_id
  );

  if (!exam) return null;

  const category = (data.categories || []).find(
    (item) => item.id === exam.category_id
  );

  if (!category) return null;

  // Fall back to legacy IDs so older records
// still receive a working detail route.
const categorySlug =
  category.url_slug || category.slug || category.id;

const paperSlug =
  paper.url_slug || paper.slug || paper.id;

  if (!categorySlug || !paperSlug) return null;

  return `/${categorySlug}/${paperSlug}`;
}

export function PaperTable({
  list = [],
  t,
  saved = [],
  toggleSave,
  examName,
  data
}) {
  const savedIds = useMemo(
    () => new Set(saved.map((paper) => paper.id)),
    [saved]
  );

  if (!list.length) {
    return (
      <Empty
        title={t.empty}
        hint={t.emptyHint}
      />
    );
  }

  return (
    <div
      className="paper-table-wrap"
      data-testid="paper-table"
    >
      <div
        className="paper-table pyq-table"
        role="table"
        aria-label="Previous year papers"
      >
        <div
          className="paper-row paper-head"
          role="row"
        >
          <span role="columnheader">{t.year}</span>
          <span role="columnheader">{t.paper}</span>
          <span role="columnheader">{t.subject}</span>
          <span role="columnheader">{t.language}</span>
          <span role="columnheader">{t.actions}</span>
        </div>

        {list.map((paper) => (
          <PaperRow
            key={paper.id}
            p={paper}
            t={t}
            isSaved={savedIds.has(paper.id)}
            toggleSave={toggleSave}
            examName={examName?.(paper)}
            detailPath={getPaperDetailPath(paper, data)}
          />
        ))}
      </div>
    </div>
  );
}

function PaperRow({
  p,
  t,
  isSaved,
  toggleSave,
  examName,
  detailPath
}) {
  const viewUrl = fileUrl(p);

  const downloadUrl = canDownload(p)
    ? fileUrl(p, true)
    : null;

  return (
    <article
      className="paper-row"
      role="row"
      data-testid={`paper-row-${p.id}`}
    >
      <span className="year-cell" role="cell">
        {p.year || '—'}
      </span>

      <div className="paper-title-cell" role="cell">
        <div className="pdf-icon">PDF</div>

        <div>
          {detailPath ? (
            <h3>
              <Link
                to={detailPath}
                className="paper-detail-link"
                data-testid={`paper-detail-${p.id}`}
                aria-label={`Open details for ${p.title}`}
              >
                {p.title}
              </Link>
            </h3>
          ) : (
            <h3>{p.title}</h3>
          )}

          {examName && (
            <small className="exam-chip">
              {examName}
            </small>
          )}

          {p.about && (
            <p className="paper-about">
              {p.about}
            </p>
          )}
        </div>
      </div>

      <span className="subject-cell" role="cell">
        {p.subject || '—'}
      </span>

      <span className="language-cell" role="cell">
        {p.language || '—'}
      </span>

      <div className="row-actions" role="cell">
        {viewUrl && (
          <a
            className="view-link"
            href={viewUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`view-paper-${p.id}`}
            aria-label={`${t.view}: ${p.title}`}
          >
            {t.view}
            <ExternalLink size={14} />
          </a>
        )}

        {downloadUrl && (
          <a
            className="dl-btn"
            href={downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`download-paper-${p.id}`}
            aria-label={`${t.download}: ${p.title}`}
          >
            <Download size={14} />
            {t.download}
          </a>
        )}

        <button
          type="button"
          className="save-btn"
          onClick={() => toggleSave(p)}
          data-testid={`save-paper-${p.id}`}
          aria-label={isSaved ? t.remove : t.save}
          aria-pressed={isSaved}
        >
          {isSaved ? (
            <BookmarkCheck size={17} />
          ) : (
            <Bookmark size={17} />
          )}

          <span>
            {isSaved ? t.remove : t.save}
          </span>
        </button>
      </div>
    </article>
  );
}
