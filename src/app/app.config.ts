import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { includeBearerTokenInterceptor } from 'keycloak-angular';

import { routes } from './app.routes';
import { provideAuth } from './auth/auth.config';
import { apiUrlInterceptor } from './config/api-url.interceptor';
import { RuntimeConfig } from './config/runtime-config';

export const createAppConfig = (config: RuntimeConfig): ApplicationConfig => ({
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAuth(config.keycloak),
    provideHttpClient(withInterceptors([includeBearerTokenInterceptor, apiUrlInterceptor(config.apiUrl)])),
    provideRouter(routes)
  ]
});
