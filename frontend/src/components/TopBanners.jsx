import { Link } from 'react-router-dom';
import { pick } from '../lib/api';

const TILE_COLORS = ['#ff0000', '#ff6a00', '#e31ad6', '#0a1aa8', '#7f8a00', '#0a8cff', '#6b0000', '#14972b'];

const WhatsAppIcon = () => <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" /></svg>;
const TelegramIcon = () => <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2l-11 6.9-4.7-1.5c-1-.3-1-1 .2-1.5L20.6 3c.9-.3 1.6.2 1.3 1.3Z" /></svg>;

export function SocialBar({ settings, t }) {
  if (!settings?.whatsapp_url && !settings?.telegram_url) return null;
  return <div className="social-bar" data-testid="social-bar">
    {settings.whatsapp_url && <a className="social-btn wa" href={settings.whatsapp_url} target="_blank" rel="noreferrer" data-testid="join-whatsapp"><WhatsAppIcon />{t.joinWhatsapp}</a>}
    {settings.telegram_url && <a className="social-btn tg" href={settings.telegram_url} target="_blank" rel="noreferrer" data-testid="join-telegram"><TelegramIcon />{t.joinTelegram}</a>}
  </div>;
}

export function HighlightTiles({ data, lang }) {
  const tiles = data.posts.filter((p) => p.highlight).slice(0, 8);
  if (!tiles.length) return null;
  return <div className="hl-tiles" data-testid="highlight-tiles">
    {tiles.map((p, i) => <Link key={p.id} to={`/post/${p.id}`} className="hl-tile" style={{ background: TILE_COLORS[i % TILE_COLORS.length] }} data-testid={`highlight-tile-${p.id}`}>{pick(lang, p, 'title')}</Link>)}
  </div>;
}
