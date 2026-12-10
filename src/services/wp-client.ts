import { getEnv } from './env-context.js';

interface WpResponse {
  data: any;
  headers: Record<string, string>;
}

const REQUEST_TIMEOUT_MS = 25_000;

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function request(
  method: string,
  endpoint: string,
  params?: Record<string, any>
): Promise<WpResponse> {
  const env = getEnv();
  const urlBase = env.WORDPRESS_SITE_URL;
  const username = env.WORDPRESS_USERNAME;
  const password = env.WORDPRESS_APP_PASSWORD;

  if (!urlBase) {
    throw new Error('WORDPRESS_SITE_URL environment variable is required');
  }
  if (!username || !password) {
    throw new Error(
      'WORDPRESS_USERNAME and WORDPRESS_APP_PASSWORD are required for WordPress API operations'
    );
  }

  const baseUrl = `${urlBase.replace(/\/$/, '')}/wp-json/wp/v2`;
  const authHeader = `Basic ${toBase64Utf8(`${username}:${password}`)}`;

  let urlStr = `${baseUrl}/${endpoint.replace(/^\//, '')}`;

  if ((method === 'GET' || method === 'DELETE') && params) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item !== undefined && item !== null) {
            searchParams.append(`${key}[]`, String(item));
          }
        }
      } else {
        searchParams.set(key, String(value));
      }
    }
    const qs = searchParams.toString();
    if (qs) urlStr += (urlStr.includes('?') ? '&' : '?') + qs;
  }

  const init: RequestInit = {
    method,
    headers: {
      Authorization: authHeader,
      'User-Agent': 'WooCommerce-MCP-Cloudflare-Worker/1.2',
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };

  if ((method === 'POST' || method === 'PUT') && params) {
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
    init.body = JSON.stringify(params);
  }

  const response = await fetch(urlStr, init);

  const headerObj: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headerObj[key.toLowerCase()] = value;
  });

  const rawText = await response.text();
  let data: any = {};
  let parsedJson = false;

  if (rawText.trim().length > 0) {
    try {
      data = JSON.parse(rawText);
      parsedJson = true;
    } catch {
      data = { message: rawText.slice(0, 300) || response.statusText };
    }
  }

  if (!response.ok) {
    const error: any = new Error(`HTTP ${response.status}`);
    error.response = { data, status: response.status };
    throw error;
  }

  if (rawText.trim().length > 0 && !parsedJson) {
    throw new Error(`Unexpected non-JSON response from WordPress (HTTP ${response.status}): ${rawText.slice(0, 200)}`);
  }

  return { data, headers: headerObj };
}

export const wpApi = {
  get: (endpoint: string, params?: Record<string, any>) => request('GET', endpoint, params),
  delete: (endpoint: string, params?: Record<string, any>) => request('DELETE', endpoint, params),
};
