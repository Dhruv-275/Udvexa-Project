import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { calculateReadingTime, normalizeBlogSlug, validateSafeLinkUrl, type BlogTocItem } from '../../shared/index.js';

const ALLOWED_IFRAME_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com',
]);

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr', 'blockquote', 'pre', 'code',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'sub', 'sup', 'mark', 'span',
  'a', 'ul', 'ol', 'li',
  'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'div', 'iframe',
];

function sanitizeRel(relRaw: string | undefined, targetBlank: boolean): string | undefined {
  const allowedTokens = new Set(['nofollow', 'sponsored', 'ugc', 'noopener', 'noreferrer']);
  const tokens = (relRaw ?? '')
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => allowedTokens.has(t));
  const out = new Set(tokens);
  if (targetBlank) {
    out.add('noopener');
    out.add('noreferrer');
  }
  return out.size ? [...out].join(' ') : undefined;
}

export function isAllowedBlogImageUrl(url: string): boolean {
  const v = url.trim();
  if (!v) return false;
  return /^(\/images\/|\/api\/v1\/media\/blog-image\/|https?:\/\/)\S+$/i.test(v);
}

export function sanitizeBlogHtml(rawInput: string, format: 'html' | 'markdown' = 'html'): string {
  const raw = (rawInput ?? '').trim();
  if (!raw) return '';
  const looksLikeMarkdown = format === 'markdown' || (!/^<[a-z]/i.test(raw) && /(^|\n)(#{1,6}\s|- |\* |\d+\.\s|\*\*)/.test(raw));
  const initialHtml = looksLikeMarkdown ? (marked.parse(raw, { async: false }) as string) : raw;

  return sanitizeHtml(initialHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'data-link-type'],
      img: ['src', 'alt', 'title', 'width', 'height', 'data-align', 'loading'],
      iframe: ['src', 'title', 'width', 'height', 'allow', 'allowfullscreen', 'frameborder'],
      h1: ['id', 'style'],
      h2: ['id', 'style'],
      h3: ['id', 'style'],
      h4: ['id', 'style'],
      h5: ['id', 'style'],
      h6: ['id', 'style'],
      p: ['style'],
      span: ['style'],
      mark: ['data-color', 'style'],
      div: ['data-youtube-video', 'style'],
      figure: ['data-align'],
      th: ['colspan', 'rowspan', 'style'],
      td: ['colspan', 'rowspan', 'style'],
      code: ['class'],
      pre: ['class'],
    },
    allowedStyles: {
      '*': {
        color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
        'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
        'text-align': [/^(left|right|center|justify)$/],
      },
    },
    allowedClasses: {
      code: [/^language-[a-z0-9_-]+$/i],
      pre: [/^language-[a-z0-9_-]+$/i],
    },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
    exclusiveFilter: (frame) => {
      if (frame.tag === 'iframe') {
        const src = frame.attribs?.src ?? '';
        try {
          const parsed = new URL(src);
          return !ALLOWED_IFRAME_HOSTS.has(parsed.hostname.toLowerCase()) || parsed.protocol !== 'https:';
        } catch {
          return true;
        }
      }
      if (frame.tag === 'img') {
        return !isAllowedBlogImageUrl(frame.attribs?.src ?? '');
      }
      return false;
    },
    transformTags: {
      a: (_tagName, attribs) => {
        const href = (attribs.href ?? '').trim();
        if (!validateSafeLinkUrl(href, true)) {
          return { tagName: 'span', attribs: {} };
        }
        const targetBlank = attribs.target === '_blank';
        const rel = sanitizeRel(attribs.rel, targetBlank);
        const next: Record<string, string> = { href };
        if (targetBlank) next.target = '_blank';
        if (rel) next.rel = rel;
        if (attribs['data-link-type'] === 'internal' || attribs['data-link-type'] === 'external') {
          next['data-link-type'] = attribs['data-link-type'];
        }
        return { tagName: 'a', attribs: next };
      },
      img: (_tagName, attribs) => ({
        tagName: 'img',
        attribs: {
          ...attribs,
          loading: attribs.loading || 'lazy',
        },
      }),
    },
  }).trim();
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function processBlogBodyForRender(rawInput: string, format: 'html' | 'markdown' = 'html'): {
  html: string;
  toc: BlogTocItem[];
  readingTimeMinutes: number;
} {
  const sanitized = sanitizeBlogHtml(rawInput, format);
  const usedIds = new Map<string, number>();
  const toc: BlogTocItem[] = [];

  const html = sanitized.replace(/<(h[1-6])([^>]*)>([\s\S]*?)<\/\1>/gi, (full, tag: string, attrs: string, inner: string) => {
    const level = Number(tag.slice(1));
    const plain = decodeBasicEntities(inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    if (!plain) return full;
    const base = normalizeBlogSlug(plain) || `section-${toc.length + 1}`;
    const count = (usedIds.get(base) ?? 0) + 1;
    usedIds.set(base, count);
    const id = count === 1 ? base : `${base}-${count}`;
    if (level >= 1 && level <= 4) {
      toc.push({ id, text: plain, level });
    }
    const cleanAttrs = attrs.replace(/\s+id="[^"]*"/gi, '');
    return `<${tag} id="${id}"${cleanAttrs}>${inner}</${tag}>`;
  });

  return {
    html,
    toc,
    readingTimeMinutes: calculateReadingTime(html),
  };
}
