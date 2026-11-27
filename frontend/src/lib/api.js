
import axios from "axios";

// CRA + CRACO compatible environment variable
const BACKEND_URL = (
  process.env.REACT_APP_BACKEND_URL ||
  "https://expyq-iyeh.onrender.com"
).replace(/\/+$/, "");

export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  timeout: 65000, // Render cold start may take 50+ seconds
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach admin token to requests
api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem("admin-token");

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (error) {
    console.warn("Unable to read admin token:", error);
  }

  return config;
});

// Extract Google Drive file ID
export const driveId = (url = "") =>
  (url.match(/\/d\/([\w-]{10,})/) ||
    url.match(/[?&]id=([\w-]{10,})/) ||
    [])[1];

// Generate paper download URL
export function fileUrl(p, download = false) {
  if (p.file_path || p.drive_file_id) {
    return `${API}/papers/${p.id}/file${
      download ? "?download=true" : ""
    }`;
  }

  const id = driveId(p.drive_url || p.official_url);

  if (!id) {
    return p.drive_url || p.official_url;
  }

  return `${API}/papers/${p.id}/file${
    download ? "?download=true" : ""
  }`;
}

export const canDownload = (p) =>
  Boolean(
    p.file_path ||
      p.drive_file_id ||
      driveId(p.drive_url || p.official_url)
  );

// User-friendly error messages
export function errorText(err) {
  const detail = err?.response?.data?.detail;

  if (err?.code === "ECONNABORTED") {
    return "Server is taking too long to respond. Please try again.";
  }

  if (!err?.response) {
    return "Unable to connect to the server. Please check your internet connection.";
  }

  if (!detail) {
    return "Something went wrong. Please try again.";
  }

  if (typeof detail === "string") {
    return detail;
  }

  if (Array.isArray(detail)) {
    return detail
      .map((item) => item?.msg || JSON.stringify(item))
      .join(" ");
  }

  return String(detail);
}

export const pick = (lang, obj, key) =>
  (lang === "hi" && obj?.[`${key}_hi`]) ||
  obj?.[key] ||
  "";
