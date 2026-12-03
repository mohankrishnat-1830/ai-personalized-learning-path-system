import axios, { AxiosError } from 'axios';

const RAW_ENV_API_URL = import.meta.env.VITE_API_BASE_URL;
const API_BASE_URL =
  import.meta.env.DEV &&
  typeof RAW_ENV_API_URL === 'string' &&
  /^https?:\/\/(127\.0\.0\.1|localhost):5000\/api\/v1\/?$/i.test(RAW_ENV_API_URL)
    ? '/api/v1'
    : RAW_ENV_API_URL || '/api/v1';

let inMemoryAccessToken: string | null = null;

export function setInMemoryToken(token: string | null) {
  inMemoryAccessToken = token;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

export function extractApiError(error: unknown, fallback = 'Request failed. Please try again.'): string {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<{ message?: string; error?: { code?: string } }>;
    if (!axiosErr.response) {
      return 'Unable to reach the Flask API server. Ensure Flask (port 5000) and MongoDB are running.';
    }
    return axiosErr.response.data?.message || fallback;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}
