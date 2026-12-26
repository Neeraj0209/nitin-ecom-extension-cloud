import { FLIPKART_ROUTE_REGEX, PLATFORMS, SUPPORTED_ROUTE_REGEX } from './contracts.js';

export function detectPlatformFromUrl(urlString) {
  try {
    const { hostname } = new URL(urlString);
    if (hostname === 'supplier.meesho.com') return PLATFORMS.meesho;
    if (hostname === 'seller.flipkart.com') return PLATFORMS.flipkart;
    return null;
  } catch {
    return null;
  }
}

export function isSupportedMeeshoHost(urlString) {
  return detectPlatformFromUrl(urlString) === PLATFORMS.meesho;
}

export function isSupportedHost(urlString) {
  return detectPlatformFromUrl(urlString) !== null;
}

export function isSupportedCatalogRoute(urlString, expectedPlatform = null) {
  try {
    const parsed = new URL(urlString);
    const platform = detectPlatformFromUrl(urlString);
    if (!platform) return false;
    if (expectedPlatform && platform !== expectedPlatform) return false;

    if (platform === PLATFORMS.meesho) {
      return SUPPORTED_ROUTE_REGEX.test(parsed.pathname);
    }

    if (platform === PLATFORMS.flipkart) {
      return FLIPKART_ROUTE_REGEX.test(parsed.hash);
    }

    return false;
  } catch {
    return false;
  }
}
