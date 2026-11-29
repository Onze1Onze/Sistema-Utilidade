const CONTENT_SECURITY_POLICY = [
  "default-src data: blob: https:",
  "img-src data: blob: https:",
  "media-src data: blob: https:",
  "script-src 'unsafe-inline' 'unsafe-eval' data: blob: https:",
  "style-src 'unsafe-inline' data: blob: https:",
  "font-src data: blob: https:",
  "connect-src https: wss:",
  "frame-src https: data: blob:",
  "worker-src blob: https:",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'none'"
].join("; ");

export function addDocumentPolicy(html) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`;
  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}\n${meta}`);
  }
  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}\n<head>${meta}</head>`);
  }
  return `<!doctype html><html><head>${meta}</head><body>${html}</body></html>`;
}

export function createSandboxFrame(html, { className = "document-frame", title = "Documento publicado" } = {}) {
  const frame = document.createElement("iframe");
  frame.className = className;
  frame.title = title;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("allow", "");
  frame.setAttribute("loading", "eager");
  frame.srcdoc = addDocumentPolicy(html);
  return frame;
}

export { CONTENT_SECURITY_POLICY };
