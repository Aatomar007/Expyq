
import axios from "axios";

const BACKEND_URL = (
  process.env.REACT_APP_BACKEND_URL ||
  "https://expyq-iyeh.onrender.com"
).replace(/\/+$/, "");

export const API = `${BACKEND_URL}/api`;

// Extract Google Drive file ID from different URL formats
const driveId = (url) => {
  if (!url) return null;

  const value = String(url);

  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }

  return null;
};

// Generate PDF view/download URL
export const fileUrl = (file, download = false) => {
  if (!file) return "";

  // Paper object: use backend file route
  if (typeof file === "object") {
    const hasFile = Boolean(
      file.drive_file_id ||
      file.drive_url ||
      file.official_url ||
      file.file_path
    );

    // Backend supports Google Drive and stored files
    if (file.id && hasFile) {
      return `${API}/papers/${encodeURIComponent(file.id)}/file${
        download ? "?download=true" : ""
      }`;
    }

    // Legacy file path support
    if (file.file_path) {
      return fileUrl(file.file_path, download);
    }

    // Legacy URL support
    file =
      file.drive_url ||
      file.official_url ||
      file.drive_file_id ||
      "";

    if (!file) return "";
  }

  const value = String(file);

  // Google Drive URL or ID
  const id = driveId(value);

  if (id) {
    return `https://drive.google.com/uc?export=${
      download ? "download" : "view"
    }&id=${id}`;
  }

  // Already a complete URL
  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  // Backend/local file path
  return `${BACKEND_URL}/${value.replace(/^\/+/, "")}`;
};

// Check whether a paper has an attached PDF
export const canDownload = (paper) => {
  if (!paper) return false;

  return Boolean(
    paper.drive_file_id ||
    paper.drive_url ||
    paper.file_path ||
    paper.official_url
  );
};

// Select language-specific content
export const pick = (lang, obj, field) => {
  if (!obj) return "";

  return (
    (lang === "hi" && obj[`${field}_hi`]) ||
    obj[field] ||
    ""
  );
};

// Axios API instance
export const api = axios.create({
  baseURL: API,
  timeout: 65000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach admin token and handle FormData uploads
api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem("admin-token");

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (error) {
    console.warn("Unable to read admin token:", error);
  }

  // Let browser set multipart/form-data boundary automatically
  if (
    typeof FormData !== "undefined" &&
    config.data instanceof FormData
  ) {
    if (config.headers?.delete) {
      config.headers.delete("Content-Type");
    } else if (config.headers) {
      delete config.headers["Content-Type"];
      delete config.headers["content-type"];
    }
  }

  return config;
});

// Read API error message
export const errorText = (error) => {
  return (
    error?.response?.data?.detail ||
    error?.response?.data?.message ||
    error?.message ||
    "Something went wrong. Please try again."
  );
};
