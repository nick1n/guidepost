import { Effect, Option, Schema, Stream } from "effect";
import type { HttpClientResponse } from "effect/http";

const errorBody = Schema.Struct({
  errors: Schema.Array(
    Schema.Struct({
      message: Schema.String,
      extensions: Schema.optionalKey(Schema.Struct({ code: Schema.String })),
    }),
  ),
});
const decodeErrors = Schema.decodeUnknownOption(Schema.fromJsonString(errorBody));

export interface ShopRequest {
  url: string;
  startedAt: string;
  status?: number;
  headers?: Record<string, string>;
  body?: typeof errorBody.Type | string;
}

export function diagnosticHeaders(headers: HttpClientResponse.HttpClientResponse["headers"]) {
  const result: Record<string, string> = {};
  for (const name of ["date", "content-type", "server", "x-request-id", "cf-ray", "cf-mitigated", "retry-after", "accept-signature"]) {
    const value = headers[name];
    if (value) result[name] = value;
  }
  // Shopify can put session identifiers in Server-Timing descriptions. Keep only measured durations.
  const durations = headers["server-timing"]
    ?.replace(/"(?:[^"\\]|\\.)*"/g, "")
    .split(",")
    .flatMap((metric) => {
      const name = metric.trim().split(";")[0];
      const duration = /;\s*dur=([\d.]+)\s*(?:;|$)/i.exec(metric);
      return name && /^[\w.-]+$/.test(name) && duration ? [`${name};dur=${duration[1]}`] : [];
    });
  if (durations?.length) result["server-timing"] = durations.join(", ");
  return result;
}

export function diagnosticBody(response: HttpClientResponse.HttpClientResponse) {
  let size = 0;
  const limit = 16 * 1024;
  return response.stream.pipe(
    Stream.takeUntil((chunk) => (size += chunk.length) >= limit),
    Stream.runCollect,
    Effect.map((chunks) => {
      const text = Buffer.concat(chunks, Math.min(size, limit)).toString("utf8").trim();
      const errors = decodeErrors(text);
      if (Option.isSome(errors)) return errors.value;
      const title = /<title[^>]*>([^<]{1,256})<\/title>/i.exec(text);
      if (title) return title[1];
      if (response.headers["content-type"]?.startsWith("text/plain") && /^[a-zA-Z .,!?-]{1,256}$/.test(text)) return text;
      return "[No recognized error message]";
    }),
    Effect.timeout("2 seconds"),
    Effect.catch(() => Effect.succeed("[Body unavailable]")),
  );
}
