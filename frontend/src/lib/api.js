
import axios from "axios";

const BACKEND_URL = (
  process.env.REACT_APP_BACKEND_URL ||
  "https://expyq-iyeh.onrender.com"
).replace(/\/+$/, "");

// API URL
export const API = `${BACKEND_URL}/api`;

// Extract Google Drive file ID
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

// Convert file paths into usable URLs
export const fileUrl = (file, download = false) => {
  if (!file) return "";

  // Support both string and paper object
  if (typeof file === "object") {
    const path = file.file_path;

    if (path) {
      return fileUrl(path, download);
    }

    file = file.official_url;
    if (!file) return "";
  }

  const value = String(file);

  // Google Drive URL
  const id = driveId(value);

  if (id) {
    return `https://drive.google.com/uc?export=${download ? "download" : "view"}&id=${id}`;
  }

  // Already an absolute URL
  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  // Backend relative path
  return `${BACKEND_URL}/${value.replace(/^\/+/, "")}`;
};

// Check whether paper can be downloaded
export const canDownload = (paper) => {
  if (!paper) return false;

  return Boolean(
    paper.file_path ||
    driveId(paper.official_url)
  );
};

// Hindi / English field selector
export const pick = (lang, obj, field) => {
  if (!obj) return "";

  return (
    (lang === "hi" && obj[`${field}_hi`]) ||
    obj[field] ||
    ""
  );
};

// Axios instance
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

  // Let browser set multipart Content-Type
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

// Extract readable error message
export const errorText = (error) => {
  return (
    error?.response?.data?.detail ||
    error?.response?.data?.message ||
    error?.message ||
    "Something went wrong. Please try again."
  );
};

// Get Hindi or English field according to selected language
export const pick = (lang, obj, field) => {
  if (!obj) return "";

  if (lang === "hi" && obj[`${field}_hi`]) {
    return obj[`${field}_hi`];
  }

  return obj[field] || "";
};


