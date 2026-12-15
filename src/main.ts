import { bootstrapApplication } from '@angular/platform-browser';
import { createAppConfig } from './app/app.config';
import { App } from './app/app';
import { loadRuntimeConfig } from './app/config/runtime-config';

loadRuntimeConfig()
  .then((config) => bootstrapApplication(App, createAppConfig(config)))
  .catch((err) => {
    console.error(err);
    document.body.textContent = 'OwlInsight could not start. Please reload the page or try again later.';
  });
