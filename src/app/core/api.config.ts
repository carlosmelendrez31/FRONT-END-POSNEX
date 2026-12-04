const configuredBase = document.querySelector<HTMLMetaElement>('meta[name="posnex-api-base"]')?.content.trim();
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export const API_BASE_URL = new URL(
  configuredBase || (local ? 'http://localhost:5071/api/v1' : '/api/v1'),
  location.origin
).href.replace(/\/+$/, '');
