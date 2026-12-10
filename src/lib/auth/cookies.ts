export function shouldUseSecureCookies(): boolean {
  if (process.env.NODE_ENV !== 'production') return false;
  if (process.env.ALLOW_INSECURE_LOCAL_COOKIES !== 'true') return true;

  const configuredUrl = process.env.NEXTAUTH_URL?.trim();
  if (!configuredUrl) return true;

  try {
    const url = new URL(configuredUrl);
    const isLoopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
    return !(isLoopback && url.protocol === 'http:');
  } catch {
    return true;
  }
}
