import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { apiUrlInterceptor } from './api-url.interceptor';
import { loadRuntimeConfig } from './runtime-config';

const KEYCLOAK = { url: 'https://auth.example.com', realm: 'owls', clientId: 'client' };

describe('runtime config', () => {
  afterEach(() => vi.unstubAllGlobals());

  function serve(body: unknown, status = 200): void {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
  }

  it('is read from config.json', async () => {
    serve({ apiUrl: 'https://api.example.com/', keycloak: KEYCLOAK });
    expect(await loadRuntimeConfig()).toEqual({ apiUrl: 'https://api.example.com', keycloak: KEYCLOAK });
  });

  it('is rejected when missing or incomplete', async () => {
    serve({}, 404);
    await expect(loadRuntimeConfig()).rejects.toThrow('404');
    serve({ apiUrl: '', keycloak: { url: 'https://auth.example.com' } });
    await expect(loadRuntimeConfig()).rejects.toThrow('incomplete');
  });

  it('sends only API calls to the gateway', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiUrlInterceptor('https://api.example.com')])),
        provideHttpClientTesting()
      ]
    });
    const http = TestBed.inject(HttpClient);
    http.get('/api/analyses').subscribe();
    http.get('/silent-check-sso.html').subscribe();

    const requests = TestBed.inject(HttpTestingController);
    requests.expectOne('https://api.example.com/api/analyses');
    requests.expectOne('/silent-check-sso.html');
  });
});
