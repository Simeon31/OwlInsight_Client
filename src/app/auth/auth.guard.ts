import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { createAuthGuard } from 'keycloak-angular';

/** Analysis pages require a logged-in user; anyone else is sent to the root page. */
export const authGuard = createAuthGuard<CanActivateFn>(async (_route, _state, authData) => {
  return authData.authenticated ? true : inject(Router).parseUrl('/');
});
