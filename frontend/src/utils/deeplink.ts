// Deep link utility helpers
// Centralizes logic for constructing shareable URLs that work as app links.

const APP_SCHEME = 'kadhaishorts://';
const WEB_DOMAIN = 'https://calm-forest-0dc84d200.1.azurestaticapps.net';

export type DeepLinkType = 'video' | 'coins';

export function buildAppPath(type: DeepLinkType, params: Record<string, any> = {}): string {
  switch (type) {
    case 'video': {
      const { episodeId, showId } = params; // episode id + optional show id
      if (!episodeId) return 'video';
      // If showId provided include it to satisfy share format: baseurl/video/episode_id/show_id
      return showId ? `video/${episodeId}/${showId}` : `video/${episodeId}`;
    }
    case 'coins':
      return 'coins';
    default:
      return '';
  }
}

export function buildUniversalLink(type: DeepLinkType, params: Record<string, any> = {}): string {
  const path = buildAppPath(type, params);
  // Prefer primary domain if you later configure AASA / Digital Asset Links
  return `${WEB_DOMAIN}/${path}`; // Using fallback domain as primary for now
}

export function buildFallbackWebLink(type: DeepLinkType, params: Record<string, any> = {}): string {
  const path = buildAppPath(type, params);
  return `${WEB_DOMAIN}/${path}`;
}

export function buildShareTargets(type: DeepLinkType, params: Record<string, any> = {}) {
  const path = buildAppPath(type, params);
  return {
    scheme: `${APP_SCHEME}${path}`,
    universal: buildUniversalLink(type, params),
    fallback: buildFallbackWebLink(type, params),
  };
}

export function buildSmartShareUrl(type: DeepLinkType, params: Record<string, any> = {}) {
  const targets = buildShareTargets(type, params);
  // Strategy: Share universal link (works on web & eligible for app association later)
  return targets.universal;
}

export default {
  buildAppPath,
  buildUniversalLink,
  buildFallbackWebLink,
  buildShareTargets,
  buildSmartShareUrl,
};
