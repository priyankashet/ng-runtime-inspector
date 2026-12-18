import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import type { HttpInterceptorFn } from '@angular/common/http';
import { mergeMap, of, timer, throwError } from 'rxjs';

/**
 * A local mock API used only by this demo. It deliberately avoids external services,
 * so the HTTP telemetry examples work offline and never send demo data to a server.
 */
export const demoApiInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/demo-api/')) return next(request);

  if (request.url.endsWith('/failure')) {
    return timer(420).pipe(
      mergeMap(() => throwError(() => new HttpErrorResponse({
        status: 503,
        statusText: 'Demo service unavailable',
        url: request.url,
        error: { message: 'This is an intentional demo failure.' },
      }))),
    );
  }

  return timer(320).pipe(
    mergeMap(() => of(new HttpResponse({
      status: 200,
      url: request.url,
      body: {
        ok: true,
        service: 'ng-runtime-inspector-demo-api',
        serverTime: new Date().toISOString(),
        message: 'Mock response returned locally. No network request was made.',
      },
    }))),
  );
};
