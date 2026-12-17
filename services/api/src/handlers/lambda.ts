import { createServiceFromEnv, routeRequest } from '../router.js';

const service = createServiceFromEnv();

interface LambdaFunctionUrlEvent {
  rawPath?: string;
  body?: string | null;
  requestContext?: {
    http?: {
      method?: string;
      path?: string;
    };
  };
}

export async function handler(event: LambdaFunctionUrlEvent) {
  const method = event.requestContext?.http?.method ?? 'GET';
  const path = event.rawPath ?? event.requestContext?.http?.path ?? '/';
  let parsedBody: unknown = undefined;

  if (event.body) {
    try {
      parsedBody = JSON.parse(event.body);
    } catch {
      return {
        statusCode: 400,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: 'INVALID_JSON', message: 'Malformed JSON body' }),
      };
    }
  }

  return routeRequest(service, { method, path, body: parsedBody });
}

