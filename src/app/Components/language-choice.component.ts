import { Component } from '@angular/core';
import { SiteFooterComponent } from './site-footer.component';
import { SiteHeaderComponent } from './site-header.component';
import { AuthLinkDirective } from '../auth/auth-link.directive';

@Component({
  selector: 'app-language-choice',
  imports: [SiteFooterComponent, SiteHeaderComponent, AuthLinkDirective],
  templateUrl: '../Pages/language-choice.html'
})
export class LanguageChoiceComponent {}
