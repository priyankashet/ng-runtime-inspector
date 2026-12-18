import { ApplicationConfig } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { ngRuntimeInspectorInterceptor, provideNgRuntimeInspector } from 'ng-runtime-inspector';
import { demoApiInterceptor } from './demo-api.interceptor';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
    provideHttpClient(withInterceptors([
      ngRuntimeInspectorInterceptor,
      demoApiInterceptor,
    ])),
    provideNgRuntimeInspector({
      sampleIntervalMs: 1500,
      trackNavigation: true,
      trackErrors: true,
      trackResources: true,
      trackLongTasks: true,
    }),
  ],
};
