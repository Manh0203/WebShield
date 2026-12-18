import axios from 'axios';

const TOKEN_STORAGE_KEY = 'webshield_access_token';
const USER_STORAGE_KEY = 'webshield_user';

export const getStoredToken = () => localStorage.getItem(TOKEN_STORAGE_KEY);
export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const saveAuthSession = (token, user) => {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
};

export const clearAuthSession = () => {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
};

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 8000,
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Normalize FastAPI JSON errors and Nginx/ModSecurity 403/429 HTML responses
 * into a uniform { status, error, message, retryAfter, ruleId, requestId } shape.
 */
export function normalizeApiError(err) {
  if (!err?.response) {
    return {
      status: 0,
      isNetworkError: true,
      error: 'NETWORK_ERROR',
      message: 'Không kết nối được tới máy chủ API (/api).',
    };
  }

  const { status, data, headers } = err.response;
  if ([502, 503, 504].includes(status)) {
    return { status, error: 'SERVICE_UNAVAILABLE', message: 'Máy chủ tạm thời không phản hồi.' };
  }
  const reqId = headers?.['x-request-id'] || null;

  // Nginx / ModSecurity returns HTML on edge blocks instead of FastAPI JSON
  if (typeof data === 'string') {
    if (status === 403) {
      return {
        status,
        error: 'BLOCKED',
        message:
          'Yêu cầu đã bị chặn ngay tại Security Gateway (Nginx + ModSecurity OWASP CRS 4.31.0).',
        ruleId: 'OWASP-CRS',
        requestId: reqId,
      };
    }
    if (status === 429) {
      return {
        status,
        error: 'TOO_MANY_REQUESTS',
        message: 'Quá giới hạn tốc độ truy cập tại Gateway (Nginx limit_req).',
        retryAfter: 15,
        ruleId: 'NGX-LIMIT',
        requestId: reqId,
      };
    }
  }

  const payload = typeof data === 'object' && data !== null ? data : {};
  return {
    status,
    isNetworkError: false,
    error: payload.error || (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : 'HTTP_ERROR'),
    message: payload.message || payload.detail || `Yêu cầu thất bại (HTTP ${status}).`,
    retryAfter: payload.retry_after || 15,
    ruleId: payload.rule_id || 'SEC-POLICY',
    requestId: reqId,
  };
}

export async function checkBackendHealth() {
  try {
    const res = await apiClient.get('/health', { timeout: 2500 });
    return res.data?.status === 'ok';
  } catch {
    return false;
  }
}
