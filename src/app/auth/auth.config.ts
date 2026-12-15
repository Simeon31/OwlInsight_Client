import { EnvironmentProviders } from '@angular/core';
import {
  AutoRefreshTokenService,
  createInterceptorCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  IncludeBearerTokenCondition,
  provideKeycloak,
  UserActivityService,
  withAutoRefreshToken
} from 'keycloak-angular';
import { RuntimeConfig } from '../config/runtime-config';

/** Where users land after logging out: the app's root origin. */
export const LOGGED_OUT_REDIRECT_URI = `${window.location.origin}/`;

/** Only requests to our own /api get the bearer token; apiUrlInterceptor then sends them to the API Gateway. */
const apiCondition = createInterceptorCondition<IncludeBearerTokenCondition>({
  urlPattern: /^\/api(\/.*)?$/i
});

/** @param keycloak the realm must be the one the API Gateway validates tokens with */
export function provideAuth(keycloak: RuntimeConfig['keycloak']): EnvironmentProviders {
  return provideKeycloak({
    config: keycloak,
    initOptions: {
      onLoad: 'check-sso',
      pkceMethod: 'S256',
      checkLoginIframe: false,
      silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`
    },
    features: [
      withAutoRefreshToken({
        sessionTimeout: 30 * 60 * 1000,
        onInactivityTimeout: 'logout',
        logoutOptions: { redirectUri: LOGGED_OUT_REDIRECT_URI }
      })
    ],
    providers: [
      // Required by withAutoRefreshToken (not provided in root by keycloak-angular).
      AutoRefreshTokenService,
      UserActivityService,
      { provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG, useValue: [apiCondition] }
    ]
  });
}
