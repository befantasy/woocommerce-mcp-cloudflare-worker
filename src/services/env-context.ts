import { AsyncLocalStorage } from 'node:async_hooks';

export interface Env {
  WORDPRESS_SITE_URL: string;
  WOOCOMMERCE_CONSUMER_KEY: string;
  WOOCOMMERCE_CONSUMER_SECRET: string;
  WORDPRESS_USERNAME?: string;
  WORDPRESS_APP_PASSWORD?: string;
  MCP_AUTH_TOKEN?: string;
  WOOCOMMERCE_MCP_READ_ONLY?: string;
}

export const envStorage = new AsyncLocalStorage<Env>();

export function getEnv(): Env {
  const env = envStorage.getStore();
  if (!env) {
    throw new Error('Worker env context is not initialized');
  }
  return env;
}
