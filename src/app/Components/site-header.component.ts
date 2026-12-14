import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {NgOptimizedImage} from '@angular/common';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [RouterLink, NgOptimizedImage],
  templateUrl: './site-header.component.html'
})
export class SiteHeaderComponent {
  private readonly auth = inject(AuthService);

  protected readonly menuOpen = signal(false);
  protected readonly authenticated = this.auth.authenticated;
  protected readonly userName = this.auth.userName;

  protected toggleMenu(): void {
    this.menuOpen.update((isOpen) => !isOpen);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected login(): void {
    this.closeMenu();
    this.auth.login();
  }

  protected logout(): void {
    this.closeMenu();
    this.auth.logout();
  }
}
