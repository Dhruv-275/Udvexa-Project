import DOMPurify from 'dompurify';
import Markdown from 'react-markdown';
import { useEffect, useState, type MouseEvent } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BookOpen, Calendar, Check, Clock, Copy, Facebook,
  Linkedin, List, MessageCircle, Search, Share2, Tag, User as UserIcon, X,
} from 'lucide-react';
import type { Blog, BlogTocItem } from '@/shared';
import { statusOf } from '@/api/client';
import { Breadcrumbs, PageHeader } from '@/components/ui/Section';
import { ErrorNotice, Notice, PageSpinner, Skeleton } from '@/components/ui/States';
import { useBlog, useBlogMeta, useBlogPreview, useBlogs } from '@/hooks/queries';
import { useSeo } from '@/seo/useSeo';
import { formatDate } from '@/utils/format';
import { NotFoundPage } from './InfoPages';

const ALLOWED_IFRAME_PREFIXES = [
  'https://www.youtube.com/embed/',
  'https://youtube.com/embed/',
  'https://www.youtube-nocookie.com/embed/',
  'https://player.vimeo.com/video/',
];

function sanitizeRenderedHtml(raw: string): string {
  return DOMPurify.sanitize(raw, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['target', 'rel', 'data-link-type', 'data-align', 'allow', 'allowfullscreen', 'frameborder', 'loading', 'id', 'colspan', 'rowspan', 'style'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|\/(?!\/)|#)/i,
  }).replace(/<iframe[^>]*src="([^"]*)"[^>]*>[\s\S]*?<\/iframe>/gi, (full, src: string) =>
    ALLOWED_IFRAME_PREFIXES.some((prefix) => src.startsWith(prefix)) ? full : '',
  );
}

function ArticleBody({
  post,
  renderedHtml,
}: {
  post: Blog;
  renderedHtml?: string;
}) {
  const navigate = useNavigate();
  const handleInternalClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement | null)?.closest('a');
    if (!target) return;
    const href = target.getAttribute('href');
    if (href && href.startsWith('/') && !href.startsWith('//') && !target.getAttribute('target')) {
      e.preventDefault();
      navigate(href);
    }
  };

  if (renderedHtml || /^<[a-z]/i.test((post.body ?? '').trim())) {
    const safeHtml = sanitizeRenderedHtml(renderedHtml || post.body || '');
    return (
      <div
        className="prose mt-8 text-lg"
        onClick={handleInternalClick}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    );
  }
  return (
    <div className="prose mt-8 text-lg" onClick={handleInternalClick}>
      <Markdown>{post.body}</Markdown>
    </div>
  );
}

function TableOfContents({ items }: { items: BlogTocItem[] }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label="Table of contents" className="rounded-2xl border border-line bg-mist p-5">
      <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy">
        <List className="size-4 text-royal" aria-hidden />
        <span>On this page</span>
      </div>
      <ol className="space-y-1.5 text-sm">
        {items.map((h) => (
          <li key={h.id} style={{ paddingLeft: `${Math.max(0, h.level - 2) * 12}px` }}>
            <a
              href={`#${h.id}`}
              className="block rounded-lg px-2 py-1 text-muted transition-colors hover:bg-white hover:text-royal focus-visible:outline-2 focus-visible:outline-royal"
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function ShareBar({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable */ }
  };

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Share this article">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
        <Share2 className="size-3.5" aria-hidden />Share
      </span>
      <a
        href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on WhatsApp"
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy transition-colors hover:border-royal hover:text-royal"
      >
        <MessageCircle className="size-3.5" aria-hidden />WhatsApp
      </a>
      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on LinkedIn"
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy transition-colors hover:border-royal hover:text-royal"
      >
        <Linkedin className="size-3.5" aria-hidden />LinkedIn
      </a>
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on Facebook"
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy transition-colors hover:border-royal hover:text-royal"
      >
        <Facebook className="size-3.5" aria-hidden />Facebook
      </a>
      <a
        href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on X"
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy transition-colors hover:border-royal hover:text-royal"
      >
        X / Twitter
      </a>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy transition-colors hover:border-royal hover:text-royal"
      >
        {copied ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
        {copied ? 'Copied!' : 'Copy link'}
      </button>
    </div>
  );
}

function BlogCard({ post }: { post: Blog }) {
  const cat = post.category && typeof post.category === 'object' ? post.category : null;
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-royal/40 hover:shadow-goal">
      <Link to={`/blog/${post.slug}`} className="block aspect-[16/9] overflow-hidden bg-tint">
        {post.image ? (
          <img
            src={post.image}
            alt={post.imageAlt || post.title}
            loading="lazy"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-tint via-white to-slate-100 text-royal/50">
            <BookOpen className="size-10" aria-hidden />
          </div>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          {cat && (
            <span className="rounded-full bg-tint px-2.5 py-0.5 text-royal">{cat.name}</span>
          )}
          <span className="inline-flex items-center gap-1 text-muted font-medium">
            <Clock className="size-3.5" aria-hidden />{post.readingTimeMinutes ?? 1} min read
          </span>
        </div>
        <h2 className="mt-3 text-xl leading-snug">
          <Link to={`/blog/${post.slug}`} className="transition-colors group-hover:text-royal">
            {post.title}
          </Link>
        </h2>
        {post.excerpt && (
          <p className="mt-2.5 line-clamp-3 flex-1 text-[0.95rem] text-muted">{post.excerpt}</p>
        )}
        <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
          <span className="font-medium text-navy">{post.author}</span>
          <span>{post.publishedAt ? formatDate(post.publishedAt) : ''}</span>
        </div>
      </div>
    </article>
  );
}

export function BlogPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const category = params.get('category') || '';
  const tag = params.get('tag') || '';
  const sort = params.get('sort') || 'newest';
  const urlQ = params.get('q') || '';
  const [searchInput, setSearchInput] = useState(urlQ);

  useEffect(() => setSearchInput(urlQ), [urlQ]);

  useEffect(() => {
    if (searchInput === urlQ) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (searchInput.trim()) next.set('q', searchInput.trim());
      else next.delete('q');
      next.delete('page');
      setParams(next);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useSeo({
    title: 'Insights, Ideas & Latest Updates | Udvexa Blog',
    description: 'Practical study guides, JEE and NEET preparation tips, NCERT strategies, and updates from Udvexa.',
    jsonLd: [
      {
        '@type': 'Blog',
        name: 'Udvexa Blog',
        description: 'Practical advice on studying, revision and exam preparation for JEE, NEET and school.',
        url: `${typeof location !== 'undefined' ? location.origin : 'https://www.udvexa.com'}/blog`,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${typeof location !== 'undefined' ? location.origin : 'https://www.udvexa.com'}/` },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${typeof location !== 'undefined' ? location.origin : 'https://www.udvexa.com'}/blog` },
        ],
      },
    ],
  });

  const metaQuery = useBlogMeta();
  const query = useBlogs({
    page,
    limit: 9,
    q: urlQ || undefined,
    category: category || undefined,
    tag: tag || undefined,
    sort,
  });

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  const resetFilters = () => {
    setSearchInput('');
    setParams({});
  };

  const hasFilters = Boolean(urlQ || category || tag || sort !== 'newest');
  const featured = !hasFilters && page === 1 ? metaQuery.data?.featured : null;
  const categories = metaQuery.data?.categories ?? [];
  const tags = metaQuery.data?.tags ?? [];

  return (
    <>
      <section className="hero-warm border-b border-line py-12 lg:py-16">
        <div className="wrap">
          <Breadcrumbs items={[{ label: 'Blog' }]} />
          <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="h-page max-w-[18ch]">Insights, Ideas & Latest Updates</h1>
              <p className="mt-4 max-w-[54ch] text-lg text-muted">
                Practical study frameworks, exam preparation strategies, and academic updates written by Udvexa mentors.
              </p>
            </div>
            <div className="relative w-full max-w-md">
              <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input
                type="search"
                aria-label="Search blog articles"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search articles, topics, or tags…"
                className="input !pl-10 !pr-10 shadow-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => updateParam('q', '')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-muted hover:text-navy"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </div>

          {/* Category & Sort Controls */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2" role="navigation" aria-label="Blog categories">
              <button
                type="button"
                onClick={() => updateParam('category', '')}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${!category ? 'bg-navy text-white' : 'border border-line bg-white text-navy hover:border-navy'}`}
              >
                All Topics
              </button>
              {categories.filter((c) => (c.postCount ?? 0) > 0 || category === c.slug).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => updateParam('category', category === c.slug ? '' : c.slug)}
                  className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${category === c.slug ? 'bg-royal text-white' : 'border border-line bg-white text-navy hover:border-royal'}`}
                >
                  {c.name} {c.postCount ? `(${c.postCount})` : ''}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              {tag && (
                <button
                  type="button"
                  onClick={() => updateParam('tag', '')}
                  className="inline-flex items-center gap-1 rounded-full bg-tint px-3 py-1 text-xs font-semibold text-royal"
                >
                  <Tag className="size-3" />#{tag} <X className="size-3" />
                </button>
              )}
              <select
                aria-label="Sort articles"
                value={sort}
                onChange={(e) => updateParam('sort', e.target.value)}
                className="input !min-h-10 !w-auto !py-1.5 text-sm"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="title">Alphabetical</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap py-12 lg:py-16">
        {/* Featured Article Hero Card */}
        {featured && (
          <section aria-label="Featured article" className="mb-12">
            <div className="grid overflow-hidden rounded-3xl border border-line bg-white shadow-goal lg:grid-cols-[1.15fr_1fr]">
              <Link to={`/blog/${featured.slug}`} className="block aspect-[16/10] overflow-hidden bg-tint lg:aspect-auto">
                {featured.image ? (
                  <img src={featured.image} alt={featured.imageAlt || featured.title} className="size-full object-cover" />
                ) : (
                  <div className="flex size-full min-h-64 items-center justify-center bg-gradient-to-br from-royal to-navy text-white/80">
                    <BookOpen className="size-16" aria-hidden />
                  </div>
                )}
              </Link>
              <div className="flex flex-col justify-between p-7 sm:p-9">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider">
                    <span className="rounded-full bg-amber/15 px-3 py-1 text-[#92400e]">Featured</span>
                    {featured.category && typeof featured.category === 'object' && (
                      <span className="rounded-full bg-tint px-3 py-1 text-royal">{featured.category.name}</span>
                    )}
                    <span className="text-muted font-medium">{featured.readingTimeMinutes ?? 1} min read</span>
                  </div>
                  <h2 className="mt-4 text-2xl sm:text-3xl leading-tight">
                    <Link to={`/blog/${featured.slug}`} className="hover:text-royal">{featured.title}</Link>
                  </h2>
                  {featured.excerpt && <p className="mt-3 text-lg text-muted">{featured.excerpt}</p>}
                </div>
                <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
                  <div className="text-sm text-muted">
                    <span className="font-semibold text-navy">{featured.author}</span>
                    {featured.publishedAt && <> · {formatDate(featured.publishedAt)}</>}
                  </div>
                  <Link to={`/blog/${featured.slug}`} className="btn btn-primary btn-go !rounded-xl">
                    Read Article<ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Article Grid + States */}
        {query.isPending ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-96 rounded-2xl" />)}
          </div>
        ) : query.isError ? (
          <ErrorNotice error={query.error} retry={query.refetch} />
        ) : query.data.items.length === 0 ? (
          <Notice
            title={hasFilters ? 'No matching articles found' : 'No published articles yet'}
            action={hasFilters && <button type="button" onClick={resetFilters} className="btn btn-primary">Reset filters</button>}
          >
            {hasFilters
              ? 'Try another search term or clear your category and tag filters.'
              : 'New study guides and exam updates from Udvexa will appear here soon.'}
          </Notice>
        ) : (
          <>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {query.data.items
                .filter((b) => !(featured && b.id === featured.id))
                .map((b) => <BlogCard key={b.id} post={b} />)}
            </div>

            {query.data.meta.totalPages > 1 && (
              <nav aria-label="Blog pagination" className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-8">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={page <= 1}
                  onClick={() => updateParam('page', String(page - 1))}
                >
                  <ArrowLeft className="size-4" aria-hidden />Newer articles
                </button>
                <span className="text-sm font-medium text-muted">Page {page} of {query.data.meta.totalPages} · {query.data.meta.total} articles</span>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={page >= query.data.meta.totalPages}
                  onClick={() => updateParam('page', String(page + 1))}
                >
                  Older articles<ArrowRight className="size-4" aria-hidden />
                </button>
              </nav>
            )}
          </>
        )}

        {/* Popular Tags */}
        {tags.length > 0 && (
          <section className="mt-14 border-t border-line pt-8">
            <h2 className="text-lg font-bold text-navy">Explore by Tag</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {tags.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => updateParam('tag', tag.toLowerCase() === t.tag.toLowerCase() ? '' : t.tag)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    tag.toLowerCase() === t.tag.toLowerCase()
                      ? 'border-royal bg-royal text-white'
                      : 'border-line bg-mist text-navy hover:border-royal'
                  }`}
                >
                  #{t.tag} ({t.count})
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function ArticleView({
  post,
  renderedHtml,
  toc = [],
  related = [],
  previous = null,
  next = null,
  isPreview = false,
}: {
  post: Blog;
  renderedHtml?: string;
  toc?: BlogTocItem[];
  related?: Blog[];
  previous?: { id: string; title: string; slug: string } | null;
  next?: { id: string; title: string; slug: string } | null;
  isPreview?: boolean;
}) {
  const origin = typeof location !== 'undefined' ? location.origin : 'https://www.udvexa.com';
  const publicUrl = `${origin}/blog/${post.slug}`;
  const seoTitle = post.metaTitle || `${post.title} | Udvexa`;
  const seoDesc = post.metaDescription || post.excerpt;
  const cat = post.category && typeof post.category === 'object' ? post.category : null;

  useSeo({
    title: seoTitle,
    description: seoDesc,
    image: post.ogImage || post.image,
    ogTitle: post.ogTitle || seoTitle,
    ogDescription: post.ogDescription || seoDesc,
    canonical: post.canonicalUrl || publicUrl,
    noindex: Boolean(isPreview || post.noIndex),
    type: 'article',
    jsonLd: isPreview ? undefined : [
      {
        '@type': 'BlogPosting',
        headline: post.title,
        description: seoDesc,
        image: post.image || `${origin}/og.png`,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        author: { '@type': 'Organization', name: post.author },
        publisher: { '@type': 'Organization', name: 'Udvexa', url: origin },
        mainEntityOfPage: { '@type': 'WebPage', '@id': post.canonicalUrl || publicUrl },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` },
          { '@type': 'ListItem', position: 3, name: post.title, item: publicUrl },
        ],
      },
    ],
  });

  return (
    <div className="pb-24">
      {isPreview && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-900">
          Preview Mode ({post.status}) — Private drafts and previews are blocked from search engines and public visitors.
        </div>
      )}

      <article className="wrap pt-8 lg:pt-12">
        <div className="mx-auto max-w-5xl">
          <Breadcrumbs
            items={[
              { label: 'Blog', to: '/blog' },
              ...(cat ? [{ label: cat.name, to: `/blog?category=${cat.slug}` }] : []),
              { label: post.title },
            ]}
          />

          <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs font-semibold">
            {cat && (
              <Link to={`/blog?category=${cat.slug}`} className="rounded-full bg-tint px-3 py-1 text-royal hover:bg-royal hover:text-white">
                {cat.name}
              </Link>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-mist px-3 py-1 text-muted">
              <Clock className="size-3.5" aria-hidden />{post.readingTimeMinutes ?? 1} min read
            </span>
          </div>

          <h1 className="h-page mt-4 max-w-[24ch]">{post.title}</h1>
          {post.excerpt && <p className="mt-4 max-w-[65ch] text-xl leading-relaxed text-muted">{post.excerpt}</p>}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-line py-4 text-sm text-muted">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-navy">
                <UserIcon className="size-4 text-royal" aria-hidden />{post.author}
              </span>
              {post.publishedAt && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="size-4" aria-hidden />Published {formatDate(post.publishedAt)}
                </span>
              )}
              {post.updatedAt && post.publishedAt && new Date(post.updatedAt).getTime() - new Date(post.publishedAt).getTime() > 86_400_000 && (
                <span>Updated {formatDate(post.updatedAt)}</span>
              )}
            </div>
            {!isPreview && <ShareBar url={publicUrl} title={post.title} />}
          </div>

          {post.image && (
            <figure className="mt-8">
              <img
                src={post.image}
                alt={post.imageAlt || post.title}
                className="max-h-[520px] w-full rounded-2xl border border-line object-cover shadow-card"
              />
              {post.imageCaption && (
                <figcaption className="mt-2.5 text-center text-sm text-muted">{post.imageCaption}</figcaption>
              )}
            </figure>
          )}

          {/* Responsive Content + Sticky TOC */}
          <div className={`mt-8 grid gap-10 ${toc.length >= 2 ? 'lg:grid-cols-[minmax(0,1fr)_270px] lg:items-start' : ''}`}>
            <div className="min-w-0">
              {toc.length >= 2 && (
                <div className="mb-8 lg:hidden">
                  <TableOfContents items={toc} />
                </div>
              )}
              <ArticleBody post={post} renderedHtml={renderedHtml} />

              {post.tags && post.tags.length > 0 && (
                <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-line pt-6">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Tags:</span>
                  {post.tags.map((t) => (
                    <Link
                      key={t}
                      to={`/blog?tag=${encodeURIComponent(t)}`}
                      className="rounded-full border border-line bg-mist px-3 py-1 text-xs font-medium text-navy hover:border-royal hover:text-royal"
                    >
                      #{t}
                    </Link>
                  ))}
                </div>
              )}

              {(previous || next) && (
                <nav aria-label="Article navigation" className="mt-10 grid gap-4 border-t border-line pt-8 sm:grid-cols-2">
                  {previous ? (
                    <Link to={`/blog/${previous.slug}`} className="rounded-2xl border border-line bg-mist p-4 transition-colors hover:border-royal">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted"><ArrowLeft className="size-3.5" />Previous Article</span>
                      <p className="mt-1 font-semibold text-navy">{previous.title}</p>
                    </Link>
                  ) : <div />}
                  {next && (
                    <Link to={`/blog/${next.slug}`} className="rounded-2xl border border-line bg-mist p-4 text-right transition-colors hover:border-royal">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">Next Article<ArrowRight className="size-3.5" /></span>
                      <p className="mt-1 font-semibold text-navy">{next.title}</p>
                    </Link>
                  )}
                </nav>
              )}
            </div>

            {toc.length >= 2 && (
              <aside className="hidden lg:sticky lg:top-28 lg:block">
                <TableOfContents items={toc} />
              </aside>
            )}
          </div>

          {related.length > 0 && (
            <section aria-labelledby="related-heading" className="mt-16 border-t border-line pt-12">
              <h2 id="related-heading" className="h-section !text-2xl sm:!text-3xl">Related Articles</h2>
              <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {related.map((item) => <BlogCard key={item.id} post={item} />)}
              </div>
            </section>
          )}
        </div>
      </article>
    </div>
  );
}

export function ArticlePage() {
  const { slug = '' } = useParams();
  const query = useBlog(slug);
  const post = query.data;
  if (query.isPending) return <PageSpinner />;
  if (!post) return statusOf(query.error) === 404 ? <NotFoundPage /> : <div className="wrap section"><ErrorNotice error={query.error} retry={query.refetch} /></div>;
  if (post.redirectedFrom && post.slug && post.slug !== slug) {
    return <Navigate to={`/blog/${post.slug}`} replace />;
  }
  return (
    <ArticleView
      post={post}
      renderedHtml={post.renderedHtml}
      toc={post.toc}
      related={post.related}
      previous={post.previous}
      next={post.next}
    />
  );
}

export function BlogPreviewPage() {
  const { token = '' } = useParams();
  const query = useBlogPreview(token);
  const post = query.data;
  if (query.isPending) return <PageSpinner />;
  if (!post) return <div className="wrap section"><ErrorNotice error={query.error} retry={query.refetch} /></div>;
  return (
    <ArticleView
      post={post}
      renderedHtml={post.renderedHtml}
      toc={post.toc}
      isPreview
    />
  );
}

export { PageHeader };
