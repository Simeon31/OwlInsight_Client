import { Directive, inject, input } from '@angular/core';
import { AuthService } from './auth.service';

/**
 * Link to a page that requires authentication.
 * Logged in: navigates to the page. Logged out: logs in first, then lands on the page.
 *
 * Usage: `<a appAuthLink="/human-language-analysis">…</a>`
 */
@Directive({
  selector: 'a[appAuthLink]',
  host: {
    '[attr.href]': 'appAuthLink()',
    '(click)': 'onClick($event)'
  }
})
export class AuthLinkDirective {
  readonly appAuthLink = input.required<string>();

  private readonly auth = inject(AuthService);

  protected onClick(event: MouseEvent): void {
    // Keep native behaviour for new-tab/window clicks; the route guard still protects the page.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.auth.openProtected(this.appAuthLink());
  }
}
