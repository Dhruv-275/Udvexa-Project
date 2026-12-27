import { useEffect } from 'react';
import routes from './routes.json';

interface Seo {
  title?: string;
  description?: string;
  image?: string;
  type?: string;
  canonical?: string;
  ogTitle?: string;
  ogDescription?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  noindex?: boolean;
  jsonLd?: object | object[];
}

function meta(attr: 'name' | 'property', key: string, value: string | undefined) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!value) return void (key === 'robots' && el?.remove());
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.content = value;
}

/** Sets the title, description, social tags, canonical link and structured data for the current page. */
export function useSeo(page: keyof typeof routes | Seo) {
  const seo: Seo = typeof page === 'string' ? routes[page] : page;
  const key = JSON.stringify(seo);
  useEffect(() => {
    const s: Seo = JSON.parse(key);
    if (!s.title) return;
    const canonicalUrl = s.canonical
      ? (s.canonical.startsWith('/') ? `${location.origin}${s.canonical}` : s.canonical)
      : location.origin + location.pathname;
    const ogTitle = s.ogTitle || s.title;
    const ogDescription = s.ogDescription || s.description;
    const ogImage = s.image || `${location.origin}/og.png`;

    document.title = s.title;
    meta('name', 'description', s.description);
    meta('property', 'og:title', ogTitle);
    meta('property', 'og:description', ogDescription);
    meta('property', 'og:type', s.type ?? 'website');
    meta('property', 'og:url', canonicalUrl);
    meta('property', 'og:image', ogImage);
    meta('name', 'twitter:card', s.twitterCard ?? 'summary_large_image');
    meta('name', 'twitter:title', ogTitle);
    meta('name', 'twitter:description', ogDescription);
    meta('name', 'twitter:image', ogImage);
    meta('name', 'robots', s.noindex ? 'noindex, nofollow' : undefined);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.append(canonical);
    }
    canonical.href = canonicalUrl;

    if (!s.jsonLd) return;
    const payload = Array.isArray(s.jsonLd)
      ? { '@context': 'https://schema.org', '@graph': s.jsonLd }
      : { '@context': 'https://schema.org', ...s.jsonLd };
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(payload);
    document.head.append(script);
    return () => script.remove();
  }, [key]);
}
