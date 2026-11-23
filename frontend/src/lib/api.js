
import axios from 'axios';

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  'https://expyq-iyeh.onrender.com';

export const API = `${BACKEND_URL.replace(/\/+$/, '')}/api`;

export const api = axios.create({
  baseURL: API,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin-token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const driveId = (url = '') =>
  (url.match(/\/d\/([\w-]{10,})/) ||
   url.match(/[?&]id=([\w-]{10,})/) ||
   [])[1];

export function fileUrl(p, download = false) {
  if (p.file_path) {
    return `${API}/papers/${p.id}/file${download ? '?download=true' : ''}`;
  }

  const id = driveId(p.official_url);
  if (!id) return p.official_url;

  return download
    ? `https://drive.google.com/uc?export=download&id=${id}`
    : `https://drive.google.com/file/d/${id}/view`;
}

export const canDownload = (p) =>
  Boolean(p.file_path || driveId(p.official_url));

export function errorText(err) {
  const d = err?.response?.data?.detail;

  if (!d) return 'Something went wrong. Please try again.';
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) {
    return d.map((e) => e?.msg || JSON.stringify(e)).join(' ');
  }

  return String(d);
}

export const pick = (lang, obj, key) =>
  (lang === 'hi' && obj?.[`${key}_hi`]) || obj?.[key] || '';
