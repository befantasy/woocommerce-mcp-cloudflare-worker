import { getEnv } from './env-context.js';

const REQUEST_TIMEOUT_MS = 25_000;

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export class WooCommerceRestApiClient {
  url: string;
  consumerKey: string;
  consumerSecret: string;
  version: string;

  constructor(options: { url: string; consumerKey: string; consumerSecret: string; version?: string }) {
    this.url = options.url.replace(/\/$/, '');
    this.consumerKey = options.consumerKey;
    this.consumerSecret = options.consumerSecret;
    this.version = options.version || 'wc/v3';
  }

  private async request(method: string, endpoint: string, params?: Record<string, any>, data?: any) {
    if (!this.url || !this.consumerKey || !this.consumerSecret) {
      throw new Error('WORDPRESS_SITE_URL, WOOCOMMERCE_CONSUMER_KEY, and WOOCOMMERCE_CONSUMER_SECRET must be configured.');
    }

    let fullUrl = `${this.url}/wp-json/${this.version}/${endpoint.replace(/^\//, '')}`;
    if (params && (method === 'GET' || method === 'DELETE')) {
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
      if (qs) {
        fullUrl += (fullUrl.includes('?') ? '&' : '?') + qs;
      }
    }

    const auth = toBase64Utf8(`${this.consumerKey}:${this.consumerSecret}`);
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        'User-Agent': 'WooCommerce-MCP-Cloudflare-Worker/1.2',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    };

    if (data && (method === 'POST' || method === 'PUT')) {
      init.body = JSON.stringify(data);
    }

    const res = await fetch(fullUrl, init);
    const rawText = await res.text();
    let resData: any = {};
    let parsedJson = false;

    if (rawText.trim().length > 0) {
      try {
        resData = JSON.parse(rawText);
        parsedJson = true;
      } catch {
        resData = { message: rawText.slice(0, 300) || res.statusText };
      }
    }

    if (!res.ok) {
      const err: any = new Error(`HTTP ${res.status}`);
      err.response = { status: res.status, data: resData };
      throw err;
    }

    if (rawText.trim().length > 0 && !parsedJson) {
      throw new Error(`Unexpected non-JSON response from WooCommerce (HTTP ${res.status}): ${rawText.slice(0, 200)}`);
    }

    const headerObj: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headerObj[key.toLowerCase()] = value;
    });

    return {
      status: res.status,
      data: resData,
      headers: headerObj,
    };
  }

  get(endpoint: string, params?: Record<string, any>) {
    return this.request('GET', endpoint, params);
  }

  post(endpoint: string, data?: any) {
    return this.request('POST', endpoint, undefined, data);
  }

  put(endpoint: string, data?: any) {
    return this.request('PUT', endpoint, undefined, data);
  }

  delete(endpoint: string, params?: Record<string, any>) {
    return this.request('DELETE', endpoint, params);
  }
}

function getClient(): WooCommerceRestApiClient {
  const env = getEnv();
  const url = env.WORDPRESS_SITE_URL || '';
  const consumerKey = env.WOOCOMMERCE_CONSUMER_KEY || '';
  const consumerSecret = env.WOOCOMMERCE_CONSUMER_SECRET || '';

  return new WooCommerceRestApiClient({
    url,
    consumerKey,
    consumerSecret,
  });
}

export const wooApi = {
  get: (endpoint: string, params?: Record<string, any>) => getClient().get(endpoint, params),
  post: (endpoint: string, data?: any) => getClient().post(endpoint, data),
  put: (endpoint: string, data?: any) => getClient().put(endpoint, data),
  delete: (endpoint: string, params?: Record<string, any>) => getClient().delete(endpoint, params),
};
