import { HttpInterceptorFn } from '@angular/common/http';

/**
 * Sends calls to /api to the API Gateway's own address. Must come after the bearer token interceptor, which
 * recognizes our calls by their relative /api path.
 */
export function apiUrlInterceptor(apiUrl: string): HttpInterceptorFn {
  return (request, next) =>
    next(request.url.startsWith('/api/') ? request.clone({ url: apiUrl + request.url }) : request);
}
