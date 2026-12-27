import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, BadgeCheck, BookOpen, Calendar, CheckCircle2,
  GraduationCap, Quote, Search, Sparkles, Trophy, X,
} from 'lucide-react';
import { Reveal } from '@/components/motion';
import { Breadcrumbs } from '@/components/ui/Section';
import { DemoTag } from '@/components/ui/DemoTag';
import { Photo } from '@/components/ui/Photo';
import { ErrorNotice, Notice, Skeleton } from '@/components/ui/States';
import { byGoal, goalFor } from '@/config/goals';
import { images } from '@/config/images';
import { useEnquiry } from '@/context/EnquiryContext';
import { useAchievements, useCategories, useSite, useTestimonials } from '@/hooks/queries';
import { useSeo } from '@/seo/useSeo';
import type { Achievement } from '@/shared';

interface ExamTheme {
  accent: string;
  softBg: string;
  text: string;
  border: string;
  coursePath: string;
}

function examTheme(exam: string): ExamTheme {
  const lower = exam.toLowerCase();
  if (lower.includes('neet')) {
    return {
      accent: '#1D5FD1',
      softBg: 'bg-[#EFF6FF]',
      text: 'text-[#1D5FD1]',
      border: 'border-[#BFDBFE]',
      coursePath: '/courses/neet',
    };
  }
  if (lower.includes('jee')) {
    return {
      accent: '#B84A08',
      softBg: 'bg-[#FFF7ED]',
      text: 'text-[#B84A08]',
      border: 'border-[#FED7AA]',
      coursePath: '/courses/jee',
    };
  }
  if (lower.includes('board') || lower.includes('foundation') || lower.includes('class')) {
    return {
      accent: '#157A3A',
      softBg: 'bg-[#ECFDF5]',
      text: 'text-[#157A3A]',
      border: 'border-[#A7F3D0]',
      coursePath: '/courses/foundation',
    };
  }
  return {
    accent: '#244FC5',
    softBg: 'bg-tint',
    text: 'text-royal',
    border: 'border-royal/20',
    coursePath: '/courses',
  };
}

function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading results" className="wrap space-y-12 py-12">
      <div className="grid gap-6 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-3xl border border-line bg-white p-5">
            <Skeleton className="aspect-[4/3.6] w-full rounded-2xl" />
            <div className="mt-5 space-y-3">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-4 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AchieverAvatar({ item, className = '' }: { item: Achievement; className?: string }) {
  return (
    <Photo
      image={item.image ? { src: item.image, alt: `${item.studentName} — ${item.exam} ${item.result}`, position: 'center top' } : undefined}
      sizes="(min-width: 1024px) 360px, (min-width: 640px) 45vw, 90vw"
      className={className}
      fallback={
        <div aria-hidden className="grid size-full place-items-center bg-gradient-to-br from-tint via-white to-mist">
          <div className="flex flex-col items-center gap-2 text-royal/45">
            <GraduationCap className="size-14" strokeWidth={1.35} />
            <span className="text-xs font-bold tracking-wider uppercase">{item.exam}</span>
          </div>
        </div>
      }
    />
  );
}

export function ResultsPage() {
  useSeo('/results');

  const achievementsQuery = useAchievements();
  const testimonialsQuery = useTestimonials();
  const categoriesQuery = useCategories();
  const siteQuery = useSite();
  const enquire = useEnquiry();

  const [selectedExam, setSelectedExam] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [search, setSearch] = useState('');
  const [activeItem, setActiveItem] = useState<Achievement | null>(null);

  useEffect(() => {
    if (!activeItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem]);

  const items = achievementsQuery.data ?? [];
  const categories = byGoal(categoriesQuery.data ?? []);
  const realTestimonials = useMemo(
    () => (testimonialsQuery.data ?? []).filter((t) => !t.isDemo),
    [testimonialsQuery.data],
  );

  const exams = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.exam, (counts.get(item.exam) ?? 0) + 1);
    }
    return [...counts.entries()].map(([name, count]) => ({ name, count }));
  }, [items]);

  const years = useMemo(
    () => [...new Set(items.map((i) => i.year).filter((y): y is string => Boolean(y)))].sort((a, b) => b.localeCompare(a)),
    [items],
  );

  // Feature up to 3 top ordered achievements (preferring verified non-demo items when present).
  const spotlightItems = useMemo(() => {
    const verified = items.filter((i) => !i.isDemo);
    const pool = verified.length > 0 ? verified : items;
    return pool.slice(0, 3);
  }, [items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedExam && item.exam !== selectedExam) return false;
      if (selectedYear && item.year !== selectedYear) return false;
      if (!term) return true;
      return [item.studentName, item.exam, item.result, item.year, item.note]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(term));
    });
  }, [items, selectedExam, selectedYear, search]);

  const hasActiveFilters = Boolean(selectedExam || selectedYear || search.trim());
  const latestYear = years[0] ?? '2026';

  const resetFilters = () => {
    setSelectedExam('');
    setSelectedYear('');
    setSearch('');
  };

  return (
    <div className="bg-white">
      {/* 1. Celebratory Hall-of-Fame Hero */}
      <section className="hero-warm relative overflow-hidden border-b border-line">
        <div className="wrap pt-10 pb-14 lg:pt-14 lg:pb-20">
          <Breadcrumbs items={[{ label: 'Results' }]} />

          <div className="mt-2 grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-amber/35 bg-white/90 px-3.5 py-1.5 text-xs font-bold tracking-wider uppercase text-navy shadow-xs">
                <Trophy className="size-3.5 text-amber" aria-hidden />
                Udvexa Wall of Achievers · Verified Results
              </span>

              <h1 className="mt-5 text-[clamp(2.35rem,4.7vw,3.75rem)] leading-[1.06] font-extrabold tracking-tight text-navy">
                Consistency turned into <span className="text-royal">standout results</span>.
              </h1>

              <p className="mt-5 max-w-[54ch] text-lg leading-relaxed text-ink/85 sm:text-xl">
                Every rank, percentile, and board score published here belongs to a Udvexa learner and is verified directly with the student before appearing on this wall.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <a href="#results-directory" className="btn btn-primary btn-go !rounded-xl !px-6">
                  Explore All Results
                  <ArrowRight className="size-[18px]" aria-hidden />
                </a>
                <button
                  type="button"
                  className="btn btn-outline !rounded-xl !px-6"
                  onClick={() => enquire({ type: 'demo' })}
                >
                  Book a Free Demo Class
                </button>
              </div>

              {/* Authentic Data-Derived Facts */}
              {items.length > 0 && (
                <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-navy/10 pt-7 sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-semibold tracking-wider uppercase text-muted">Published Achievers</dt>
                    <dd className="mt-1 text-2xl font-bold text-navy">{items.length} {items.length === 1 ? 'Student' : 'Students'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold tracking-wider uppercase text-muted">Exam Categories</dt>
                    <dd className="mt-1 text-2xl font-bold text-navy">{exams.length} {exams.length === 1 ? 'Track' : 'Tracks'}</dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-xs font-semibold tracking-wider uppercase text-muted">Latest Academic Year</dt>
                    <dd className="mt-1 text-2xl font-bold text-navy">Batch {latestYear}</dd>
                  </div>
                </dl>
              )}
            </div>

            {/* Right: Top Achiever Hero Card Preview (when data exists) */}
            <div className="relative">
              {spotlightItems.length > 0 ? (
                <div className="goal-grid relative overflow-hidden rounded-3xl bg-navy p-5 text-white shadow-goal sm:p-7">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber px-3 py-1 text-xs font-extrabold tracking-wide uppercase text-navy">
                      <Sparkles className="size-3.5" aria-hidden />
                      Top Highlights {latestYear}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-200">
                      <BadgeCheck className="size-4 text-amber" aria-hidden />
                      Verified
                    </span>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-1">
                    {spotlightItems.map((student) => {
                      const theme = examTheme(student.exam);
                      return (
                        <button
                          key={student.id}
                          type="button"
                          onClick={() => setActiveItem(student)}
                          className="group flex items-center gap-4 rounded-2xl border border-white/12 bg-white/[0.07] p-3 text-left transition-all hover:border-amber/60 hover:bg-white/[0.12]"
                        >
                          <div className="size-16 shrink-0 overflow-hidden rounded-xl border-2 border-white/25 bg-white">
                            <AchieverAvatar item={student} className="size-full" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-base font-bold text-white">{student.studentName}</p>
                              <span
                                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
                                style={{ backgroundColor: theme.accent }}
                              >
                                {student.exam}
                              </span>
                            </div>
                            <p className="mt-0.5 text-lg font-extrabold text-amber">{student.result}</p>
                            {student.year && (
                              <p className="text-xs text-slate-300">Academic Year {student.year}</p>
                            )}
                          </div>
                          <ArrowRight className="size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-1 group-hover:text-amber" aria-hidden />
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-4 text-xs leading-relaxed text-slate-300">
                    Click any achiever above to inspect their verified result card.
                  </p>
                </div>
              ) : (
                <div className="rounded-3xl border border-line bg-white p-8 shadow-card">
                  <div className="grid size-12 place-items-center rounded-2xl bg-tint text-royal">
                    <Award className="size-6" aria-hidden />
                  </div>
                  <h2 className="mt-5 text-2xl font-bold text-navy">Strict Result Verification</h2>
                  <p className="mt-2 text-muted">
                    Udvexa publishes results only after matching scorecards directly with each student and parent. Verified results appear here as batches finish board and entrance exams.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Loaded State */}
      {achievementsQuery.isError ? (
        <div className="wrap py-16">
          <ErrorNotice error={achievementsQuery.error} retry={() => achievementsQuery.refetch()} />
        </div>
      ) : achievementsQuery.data === undefined ? (
        <ResultsSkeleton />
      ) : items.length === 0 ? (
        <div className="wrap py-16">
          <Notice
            title="Results will be published here"
            action={
              <button type="button" className="btn btn-primary" onClick={() => enquire({ type: 'demo' })}>
                Book a Free Demo
              </button>
            }
          >
            We publish each result only after it has been verified directly with the student.
          </Notice>
        </div>
      ) : (
        <>
          {/* 2. Top Rankers & Achievers Campaign Spotlight */}
          <section aria-labelledby="spotlight-heading" className="goal-grid bg-navy py-16 text-white sm:py-20">
            <div className="wrap">
              <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase text-amber">
                    <Trophy className="size-4" aria-hidden />
                    Hall of Fame
                  </span>
                  <h2 id="spotlight-heading" className="h-section mt-2 !text-white">
                    Featured achievers across tracks
                  </h2>
                </div>
                <p className="max-w-[44ch] text-base text-slate-300">
                  Focused preparation across JEE, NEET, and Class 10 Boards — celebrated with verified scorecards.
                </p>
              </div>

              <div className={`grid gap-7 ${spotlightItems.length === 1 ? 'max-w-md' : spotlightItems.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
                {spotlightItems.map((student, idx) => {
                  const theme = examTheme(student.exam);
                  return (
                    <Reveal key={student.id} delay={idx * 0.08}>
                      <article className="group flex h-full flex-col overflow-hidden rounded-3xl border border-white/12 bg-white text-ink shadow-goal transition-transform duration-300 hover:-translate-y-1">
                        {/* Top Visual Portrait + Campaign Score Strip */}
                        <div className="relative overflow-hidden bg-tint">
                          <AchieverAvatar
                            item={student}
                            className="aspect-square w-full transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                          <div
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-navy/85 via-navy/35 to-transparent"
                          />
                          <div className="absolute top-4 left-4 flex items-center gap-2">
                            <span
                              className="rounded-full px-3 py-1 text-xs font-bold tracking-wide text-white shadow-sm"
                              style={{ backgroundColor: theme.accent }}
                            >
                              {student.exam}
                            </span>
                            {student.year && (
                              <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy shadow-xs">
                                {student.year}
                              </span>
                            )}
                          </div>
                          <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-2 text-white">
                            <div>
                              <p className="text-[11px] font-semibold tracking-wider uppercase text-amber">Achieved Score</p>
                              <p className="text-2xl leading-tight font-extrabold tracking-tight sm:text-[1.65rem]">
                                {student.result}
                              </p>
                            </div>
                            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber text-navy shadow-sm">
                              <Award className="size-5" aria-hidden />
                            </span>
                          </div>
                        </div>

                        {/* Bottom Details */}
                        <div className="flex flex-1 flex-col justify-between p-6">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-2xl font-bold text-navy">{student.studentName}</h3>
                              {student.isDemo ? (
                                <DemoTag>Sample</DemoTag>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                                  <CheckCircle2 className="size-3.5" aria-hidden />
                                  Verified
                                </span>
                              )}
                            </div>
                            {student.note && (
                              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-muted">{student.note}</p>
                            )}
                          </div>

                          <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
                            <Link
                              to={theme.coursePath}
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-royal hover:text-navy"
                            >
                              Explore {student.exam} track
                              <ArrowRight className="size-3.5" aria-hidden />
                            </Link>
                            <button
                              type="button"
                              onClick={() => setActiveItem(student)}
                              className="text-xs font-bold tracking-wide uppercase text-navy/70 hover:text-royal"
                            >
                              View Card
                            </button>
                          </div>
                        </div>
                      </article>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Search, Exam Filters & Complete Verified Result Wall */}
          <section id="results-directory" aria-labelledby="directory-heading" className="wrap py-16 sm:py-20 lg:py-24">
            <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs font-bold tracking-wider uppercase text-royal">Complete Result Directory</p>
                <h2 id="directory-heading" className="h-section mt-2">Browse by exam, year or name</h2>
              </div>
              <p className="text-sm font-medium text-muted">
                Showing <span className="font-bold text-navy">{filteredItems.length}</span> of {items.length} published {items.length === 1 ? 'result' : 'results'}
              </p>
            </div>

            {/* Filter & Search Bar */}
            <div className="mb-10 rounded-2xl border border-line bg-mist p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                {/* Exam Filter Pills */}
                <div role="group" aria-label="Filter results by exam" className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={selectedExam === ''}
                    onClick={() => setSelectedExam('')}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors ${
                      selectedExam === ''
                        ? 'border-navy bg-navy text-white'
                        : 'border-line bg-white text-navy hover:border-navy/40'
                    }`}
                  >
                    <span>All Exams</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${selectedExam === '' ? 'bg-white/20 text-white' : 'bg-mist text-muted'}`}>
                      {items.length}
                    </span>
                  </button>

                  {exams.map(({ name, count }) => {
                    const active = selectedExam === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedExam(active ? '' : name)}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors ${
                          active
                            ? 'border-royal bg-royal text-white'
                            : 'border-line bg-white text-navy hover:border-royal/40'
                        }`}
                      >
                        <span>{name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${active ? 'bg-white/20 text-white' : 'bg-mist text-muted'}`}>
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Search + Year Selector */}
                <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
                  <div className="relative min-w-[230px] flex-1 sm:w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search student or score..."
                      aria-label="Search results by student name, exam, or score"
                      className="input !min-h-[42px] !rounded-xl bg-white !pr-9 !pl-10 text-sm"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label="Clear search"
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted hover:text-navy"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </div>

                  {years.length > 1 && (
                    <div className="relative w-full sm:w-36">
                      <Calendar className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                      <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(e.target.value)}
                        aria-label="Filter results by year"
                        className="input !min-h-[42px] !rounded-xl bg-white !pl-9 text-sm"
                      >
                        <option value="">All Years</option>
                        {years.map((yr) => (
                          <option key={yr} value={yr}>{yr}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="btn btn-sm btn-outline !min-h-[42px] !rounded-xl text-sm"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Filtered Grid or No-Match Empty State */}
            {filteredItems.length === 0 ? (
              <Notice
                title="No matching results found"
                action={
                  <button type="button" className="btn btn-primary" onClick={resetFilters}>
                    Show all verified results
                  </button>
                }
              >
                No published achievements match your current filter or search query. Reset filters to view all Udvexa results.
              </Notice>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredItems.map((a) => {
                  const theme = examTheme(a.exam);
                  return (
                    <article
                      key={a.id}
                      className="fade-in group flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-royal/35 hover:shadow-card"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveItem(a)}
                        className="relative block w-full overflow-hidden bg-tint text-left"
                        aria-label={`View achievement details for ${a.studentName}`}
                      >
                        <AchieverAvatar
                          item={a}
                          className="aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <span
                          className="absolute top-3 left-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs"
                          style={{ backgroundColor: theme.accent }}
                        >
                          {a.exam}
                        </span>
                        {a.year && (
                          <span className="absolute top-3 right-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-navy shadow-xs">
                            {a.year}
                          </span>
                        )}
                      </button>

                      <div className="flex flex-1 flex-col justify-between p-5">
                        <div>
                          <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-extrabold ${theme.softBg} ${theme.border} ${theme.text}`}>
                            <Award className="size-3.5 shrink-0" aria-hidden />
                            <span>{a.result}</span>
                          </div>
                          <h3 className="mt-3 text-xl font-bold text-navy">{a.studentName}</h3>
                          {a.note && (
                            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{a.note}</p>
                          )}
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs">
                          {a.isDemo ? (
                            <DemoTag>Sample</DemoTag>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-success">
                              <BadgeCheck className="size-3.5" aria-hidden />
                              Verified Scorecard
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveItem(a)}
                            className="font-semibold text-royal hover:text-navy"
                          >
                            Details →
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Exam Tracks Behind These Results (Live DB Categories) */}
          {categories.length > 0 && (
            <section className="border-y border-line bg-mist py-16 sm:py-20">
              <div className="wrap">
                <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold tracking-wider uppercase text-royal">Programmes Behind the Results</p>
                    <h2 className="h-section mt-2">Choose your preparation track</h2>
                  </div>
                  <Link to="/courses" className="link">View all courses</Link>
                </div>

                <div className="grid gap-5 md:grid-cols-3">
                  {categories.map((c) => {
                    const g = goalFor(c);
                    return (
                      <Link
                        key={c.id}
                        to={`/courses/${c.slug}`}
                        className="group flex flex-col justify-between rounded-2xl border border-line bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-royal/40 hover:shadow-card"
                      >
                        <div>
                          <span className="inline-block rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: g.accent }}>
                            {g.sticker}
                          </span>
                          <h3 className="mt-4 text-xl font-bold text-navy group-hover:text-royal">{c.name}</h3>
                          <p className="mt-2 text-sm leading-relaxed text-muted">{c.tagline}</p>
                        </div>
                        <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-royal">
                          Explore batches <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 5. Verified Student & Parent Testimonials (Only rendered when real non-demo records exist) */}
          {realTestimonials.length > 0 && (
            <section aria-labelledby="voices-heading" className="wrap py-16 sm:py-20">
              <div className="mb-10 max-w-2xl">
                <p className="text-xs font-bold tracking-wider uppercase text-royal">Student & Parent Voices</p>
                <h2 id="voices-heading" className="h-section mt-2">In their own words</h2>
              </div>
              <div className="grid gap-6 md:grid-cols-3">
                {realTestimonials.map((t) => (
                  <blockquote key={t.id} className="flex flex-col justify-between rounded-2xl border border-line bg-white p-6 shadow-xs">
                    <div>
                      <Quote className="size-7 text-royal/25" aria-hidden />
                      <p className="mt-4 text-base leading-relaxed text-ink">“{t.quote}”</p>
                    </div>
                    <footer className="mt-6 flex items-center gap-3 border-t border-line pt-4">
                      {t.image ? (
                        <img src={t.image} alt={t.name} className="size-11 rounded-full object-cover object-top" />
                      ) : (
                        <span className="grid size-11 place-items-center rounded-full bg-tint text-sm font-bold text-royal">
                          {t.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div>
                        <p className="font-bold text-navy">{t.name}</p>
                        <p className="text-xs font-medium text-muted">{t.detail}</p>
                      </div>
                    </footer>
                  </blockquote>
                ))}
              </div>
            </section>
          )}

          {/* 6. Aspirant Call-to-Action Banner */}
          <section className="wrap py-16 sm:py-20">
            <div className="overflow-hidden rounded-3xl bg-navy text-white shadow-goal">
              <div className="grid items-center lg:grid-cols-[1.35fr_0.95fr]">
                <div className="p-8 sm:p-12 lg:p-14">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-amber">
                    <BookOpen className="size-3.5" aria-hidden />
                    Start Your Preparation Journey
                  </span>
                  <h2 className="h-section mt-4 !text-white">
                    {siteQuery.data?.cta.heading ?? 'Your Success Story Starts With Udvexa.'}
                  </h2>
                  <p className="mt-4 max-w-[46ch] text-lg text-slate-200">
                    {siteQuery.data?.cta.text ?? 'Take the first step towards your academic goals with the right guidance and preparation.'}
                  </p>
                  <div className="mt-8 flex flex-wrap gap-3.5">
                    <button
                      type="button"
                      className="btn btn-go !rounded-xl bg-white text-navy hover:bg-tint"
                      onClick={() => enquire({ type: 'demo' })}
                    >
                      Book a Free Demo
                      <ArrowRight className="size-4" aria-hidden />
                    </button>
                    <Link
                      to="/usat"
                      className="btn !rounded-xl border border-white/30 bg-transparent text-white hover:bg-white/10"
                    >
                      Explore USAT Scholarship
                    </Link>
                  </div>
                </div>
                <div className="relative min-h-72 self-stretch sm:min-h-80">
                  <Photo image={images.cta} sizes="(min-width: 1024px) 40vw, 100vw" className="absolute inset-0 size-full" />
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Achiever Detail Modal */}
      {activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="achiever-modal-title"
          className="fixed inset-0 z-50 grid place-items-center bg-navy/60 p-4 backdrop-blur-xs"
          onClick={() => setActiveItem(null)}
        >
          <div
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-line bg-white shadow-goal-lift"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActiveItem(null)}
              aria-label="Close achiever card"
              className="absolute top-4 right-4 z-10 grid size-9 place-items-center rounded-full bg-white/90 text-navy shadow-xs hover:bg-white"
            >
              <X className="size-4" aria-hidden />
            </button>

            <div className="relative bg-tint">
              <AchieverAvatar item={activeItem} className="aspect-[4/3] w-full" />
              <div className="absolute bottom-3 left-4 flex items-center gap-2">
                <span
                  className="rounded-full px-3 py-1 text-xs font-bold text-white shadow-sm"
                  style={{ backgroundColor: examTheme(activeItem.exam).accent }}
                >
                  {activeItem.exam}
                </span>
                {activeItem.year && (
                  <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy shadow-xs">
                    {activeItem.year}
                  </span>
                )}
              </div>
            </div>

            <div className="p-6 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="achiever-modal-title" className="text-2xl font-bold text-navy">{activeItem.studentName}</h2>
                {activeItem.isDemo ? (
                  <DemoTag>Sample</DemoTag>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-success">
                    <BadgeCheck className="size-3.5" aria-hidden />
                    Verified Result
                  </span>
                )}
              </div>

              <p className="mt-2 text-2xl font-extrabold text-royal">{activeItem.result}</p>
              {activeItem.note && (
                <p className="mt-3 text-base leading-relaxed text-muted">{activeItem.note}</p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
                <Link
                  to={examTheme(activeItem.exam).coursePath}
                  onClick={() => setActiveItem(null)}
                  className="btn btn-primary btn-go !rounded-xl"
                >
                  Explore {activeItem.exam} Courses
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    const exam = activeItem.exam;
                    setActiveItem(null);
                    enquire({ type: 'demo', course: exam });
                  }}
                  className="btn btn-outline !rounded-xl"
                >
                  Book a Free Demo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
