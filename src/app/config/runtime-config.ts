/**
 * Settings that differ per environment. They are read from /config.json when the app starts, so the same
 * build runs everywhere: the deployment only replaces that file. It is public; never put secrets in it.
 */
export interface RuntimeConfig {
  /** Origin of the API Gateway, e.g. https://api.example.com. Empty: same origin (the dev server proxies /api). */
  readonly apiUrl: string;
  readonly keycloak: {
    readonly url: string;
    readonly realm: string;
    readonly clientId: string;
  };
}

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  const response = await fetch('/config.json', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Unable to load /config.json (${response.status})`);
  }
  const config = (await response.json()) as Partial<RuntimeConfig>;
  const { url, realm, clientId } = config.keycloak ?? {};
  if (typeof config.apiUrl !== 'string' || !url || !realm || !clientId) {
    throw new Error('/config.json is incomplete: apiUrl and keycloak url, realm and clientId are required');
  }
  return { apiUrl: config.apiUrl.replace(/\/+$/, ''), keycloak: { url, realm, clientId } };
}
