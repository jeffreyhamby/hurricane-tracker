import { ApplicationConfig } from '@angular/core';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';

export const appConfig: ApplicationConfig = {
  providers: [
    // Angular 22: no Zone.js, change detection runs off signal writes and
    // DOM events instead of monkey-patched async APIs.
    provideZonelessChangeDetection(),
    provideHttpClient(withFetch()),
  ],
};
