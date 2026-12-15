import { computed, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import Keycloak from 'keycloak-js';
import { KEYCLOAK_EVENT_SIGNAL } from 'keycloak-angular';
import { LOGGED_OUT_REDIRECT_URI } from './auth.config';

/** Single place for authentication state and actions (login, logout, protected navigation). */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly keycloak = inject(Keycloak);
  private readonly keycloakEvent = inject(KEYCLOAK_EVENT_SIGNAL);
  private readonly router = inject(Router);

  /** Re-evaluated on every Keycloak event (ready, auth success, logout, token refresh). */
  readonly authenticated = computed(() => {
    this.keycloakEvent();
    return this.keycloak.authenticated === true;
  });

  readonly userName = computed(() => {
    this.keycloakEvent();
    const token = this.keycloak.tokenParsed;
    return (token?.['given_name'] ?? token?.['preferred_username'] ?? '') as string;
  });

  /**
   * Redirects to the Keycloak login page.
   * @param returnPath app path to land on after login; defaults to the current page.
   */
  login(returnPath?: string): void {
    const redirectUri = returnPath ? `${window.location.origin}${returnPath}` : undefined;
    this.keycloak.login({ redirectUri }).catch((error) => console.error('Unable to start login', error));
  }

  /** Logs out and returns the user to the app's root page. */
  logout(): void {
    this.keycloak
      .logout({ redirectUri: LOGGED_OUT_REDIRECT_URI })
      .catch((error) => console.error('Unable to log out', error));
  }

  /** Opens a page that requires authentication, logging in first (and returning there) if needed. */
  openProtected(path: string): void {
    if (this.authenticated()) {
      void this.router.navigateByUrl(path);
    } else {
      this.login(path);
    }
  }
}
