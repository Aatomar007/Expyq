
import axios from "axios";

const BACKEND_URL = (
  process.env.REACT_APP_BACKEND_URL ||
  "https://expyq-iyeh.onrender.com"
).replace(/\/+$/, "");

// API URL
export const API = `${BACKEND_URL}/api`;

// Convert relative file paths into full backend URLs
export const fileUrl = (url) => {
  if (!url) return "";

  const value = String(url);

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  return `${BACKEND_URL}/${value.replace(/^\/+/, "")}`;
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

  // For FormData, let browser set multipart Content-Type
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
