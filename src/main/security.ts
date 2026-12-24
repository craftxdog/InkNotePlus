// The page Inkdrop's embed plugins (X, YouTube) use to show external content.
export const embedOrigin = 'https://em.ink.md';

interface FrameLike {
  readonly url: string;
  readonly parent: FrameLike | null;
}
const originOf = (url: string) =>
  URL.canParse(url) ? new URL(url).origin : null;

/**
 * Whether a frame may load this address: the embed page itself, or what that
 * page shows inside. An isolated plugin frame never may, or it could use the
 * address to send notes out.
 */
export function isEmbedRequest(
  url: string,
  frame: FrameLike | null | undefined,
  isolatedUrl: string,
) {
  let nested = false;
  for (let current = frame; current; current = current.parent) {
    if (current.url === isolatedUrl) return false;
    if (originOf(current.url) === embedOrigin) nested = true;
  }
  return (
    (nested && url.startsWith('https://')) || originOf(url) === embedOrigin
  );
}

export function createContentSecurityPolicy(
  isDevelopment: boolean,
  developmentServerUrl?: string,
  styleNonce?: string,
): string {
  const connectSource = createConnectSource(
    isDevelopment,
    developmentServerUrl,
  );
  const scriptSource = "'self'";
  const styleSource = [
    "'self'",
    // A nonce makes browsers ignore unsafe-inline. Vite's HMR styles do not
    // carry our editor nonce, so these policies must remain mutually exclusive.
    ...(isDevelopment
      ? ["'unsafe-inline'"]
      : styleNonce
        ? [`'nonce-${styleNonce}'`]
        : []),
  ].join(' ');

  return [
    "default-src 'self'",
    `script-src ${scriptSource}`,
    `style-src ${styleSource} inknote-asset:`,
    // KaTeX/Pele emit numeric layout styles. Script execution stays self-only;
    // style elements still require the production nonce or an external sheet.
    "style-src-attr 'unsafe-inline'",
    // Remote images load only after the user allows them in the preview.
    "img-src 'self' data: inknote-asset: https:",
    "font-src 'self' inknote-asset:",
    `connect-src ${connectSource}`,
    // The sandboxed plugin host and the embed plugins' page, nothing else.
    `frame-src inknote-asset://plugin-host ${embedOrigin}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function createConnectSource(
  isDevelopment: boolean,
  developmentServerUrl: string | undefined,
): string {
  if (!isDevelopment || !developmentServerUrl) {
    return "'self'";
  }

  const serverUrl = new URL(developmentServerUrl);
  const webSocketProtocol = serverUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  const webSocketOrigin = `${webSocketProtocol}//${serverUrl.host}`;

  return `'self' ${serverUrl.origin} ${webSocketOrigin}`;
}
