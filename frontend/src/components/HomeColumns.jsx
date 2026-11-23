import { Link } from 'react-router-dom';
import { pick } from '../lib/api';

const COL_COLORS = ['#a30f12', '#1f65a8', '#2e7d32', '#6a1b9a', '#ef6c00'];

function Column({ title, color, items, footer, testid }) {
  return <div className="sr-col" style={{ '--col': color }} data-testid={testid}>
    <div className="sr-col-head">{title}</div>
    {items.length === 0 ? <p className="cat-box-empty">—</p> : <ul>{items}</ul>}
    {footer}
  </div>;
}

export function HomeColumns({ data, lang, t }) {
  return <div className="sr-cols" data-testid="home-columns">
    {data.sections.map((s, i) => {
      const posts = data.posts.filter((p) => p.section_id === s.id);
      return <Column key={s.id} testid={`section-col-${s.id}`} title={pick(lang, s, 'name')} color={COL_COLORS[i % COL_COLORS.length]}
        items={posts.slice(0, 12).map((p) => <li key={p.id}><Link to={`/post/${p.id}`} data-testid={`home-post-${p.id}`}>{pick(lang, p, 'title')}</Link></li>)}
        footer={posts.length > 12 && <Link className="sr-more" to={`/section/${s.id}`} data-testid={`section-more-${s.id}`}>{t.viewAll} →</Link>} />;
    })}
  </div>;
}
