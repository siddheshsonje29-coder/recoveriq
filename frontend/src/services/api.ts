import axios from 'axios';
import { useAuthStore } from '../store/authStore';

export function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '').trim();
  if (!configured) return '/api';
  const clean = configured.replace(/\/+$/, '');
  return clean.endsWith('/api') ? clean : `${clean}/api`;
}

const API_BASE_URL = resolveApiBaseUrl();

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original?._retry && !original?.url?.includes('/auth/login')) {
      const refreshToken = useAuthStore.getState().refreshToken;
      if (!refreshToken || isRefreshing) {
        useAuthStore.getState().clearSession();
        return Promise.reject(error);
      }
      original._retry = true;
      isRefreshing = true;
      try {
        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
        useAuthStore.getState().setAccessToken(data.accessToken);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        isRefreshing = false;
        return api(original);
      } catch {
        isRefreshing = false;
        useAuthStore.getState().clearSession();
      }
    }
    return Promise.reject(error);
  }
);
