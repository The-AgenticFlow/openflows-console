// The origin the browser used to reach the Console. In a route handler `req.url` holds the
// bind address (http://0.0.0.0:3000), so redirects built from it strand the user. The ingress
// forwards the public host and scheme in headers; the result only sends the requester back.

const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

// A proxy chain is comma-separated; the first entry is the client's.
function first(value: string | null): string | undefined {
  return value?.split(",")[0]?.trim() || undefined;
}

export function publicOrigin(headers: Headers, requestUrl: string): string {
  const url = new URL(requestUrl);
  const host = first(headers.get("x-forwarded-host")) ?? first(headers.get("host"));
  if (!host || !HOST.test(host)) return url.origin;
  const proto = first(headers.get("x-forwarded-proto"));
  const scheme = proto === "http" || proto === "https" ? proto : url.protocol.slice(0, -1);
  return `${scheme}://${host}`;
}
