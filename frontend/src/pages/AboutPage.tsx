import Markdown from 'react-markdown';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, BookOpen, CheckCircle2, Compass, GraduationCap,
  Layers, ShieldCheck, Sparkles, Target, Users,
} from 'lucide-react';
import { FacultyCard } from '@/components/FacultyCard';
import { LearningPath, WhyGrid } from '@/components/home/Sections';
import { ImageReveal, Reveal } from '@/components/motion';
import { Breadcrumbs } from '@/components/ui/Section';
import { Photo } from '@/components/ui/Photo';
import { Loaded, PageSpinner } from '@/components/ui/States';
import { goalFor, byGoal } from '@/config/goals';
import { images } from '@/config/images';
import { useEnquiry } from '@/context/EnquiryContext';
import { useAchievements, useCategories, useCourses, useFaculty, useSite } from '@/hooks/queries';
import { useSeo } from '@/seo/useSeo';

const VALUES = [
  {
    icon: Target,
    title: 'Concepts Before Shortcuts',
    text: 'Every topic starts from fundamentals so unfamiliar exam problems remain solvable under pressure.',
  },
  {
    icon: ShieldCheck,
    title: 'Honest Assessment',
    text: 'Regular timed tests show exact weak chapters instead of giving students false confidence.',
  },
  {
    icon: Users,
    title: 'Personal Attention',
    text: 'Small-group doubt resolution and transparent updates so parents always know how preparation is progressing.',
  },
  {
    icon: Layers,
    title: 'Year-Long Structure',
    text: 'Weekly study plans align school boards with JEE, NEET, and Foundation milestones without last-minute cramming.',
  },
];

export function AboutPage() {
  useSeo('/about');
  const site = useSite();
  const categories = useCategories();
  const courses = useCourses();
  const faculty = useFaculty();
  const achievements = useAchievements();
  const enquire = useEnquiry();

  const catList = byGoal(categories.data ?? []);
  const courseList = courses.data ?? [];
  const facultyList = (faculty.data ?? []).slice(0, 4);
  const resultList = (achievements.data ?? []).slice(0, 4);

  return (
    <Loaded query={site} loading={<PageSpinner />}>
      {(s) => {
        const aboutParagraphs = s.pages.about.split(/\n\s*\n/).filter(Boolean);
        const leadText = aboutParagraphs[0] ?? 'Udvexa helps students prepare for JEE, NEET and school exams through clear teaching and structured practice.';

        return (
          <div className="bg-white">
            {/* 1. Editorial Hero Section */}
            <section className="hero-warm relative overflow-hidden border-b border-line">
              <div className="wrap pt-10 pb-14 lg:pt-14 lg:pb-20">
                <Breadcrumbs items={[{ label: 'About us' }]} />

                <div className="mt-2 grid items-center gap-10 lg:grid-cols-[1.12fr_0.88fr] lg:gap-14">
                  <div>
                    <span className="inline-flex items-center gap-2 rounded-full border border-royal/20 bg-white/85 px-3.5 py-1.5 text-xs font-bold tracking-wider uppercase text-royal shadow-xs">
                      <Sparkles className="size-3.5 text-amber" aria-hidden />
                      About Udvexa · Rise Beyond Limits
                    </span>

                    <h1 className="mt-5 text-[clamp(2.35rem,4.6vw,3.65rem)] leading-[1.06] font-extrabold tracking-tight text-navy">
                      Helping students <span className="text-royal">understand deeply</span>, not just memorise.
                    </h1>

                    <p className="mt-5 max-w-[54ch] text-lg leading-relaxed text-ink/85 sm:text-xl">
                      {leadText}
                    </p>

                    <div className="mt-8 flex flex-wrap items-center gap-3.5">
                      <Link to="/courses" className="btn btn-primary btn-go !rounded-xl !px-6">
                        Explore Courses
                        <ArrowRight className="size-[18px]" aria-hidden />
                      </Link>
                      <button
                        type="button"
                        className="btn btn-outline !rounded-xl !px-6"
                        onClick={() => enquire({ type: 'demo' })}
                      >
                        Book a Free Demo
                      </button>
                    </div>

                    {/* Real Database Platform Facts (Zero Fabricated Metrics) */}
                    {courseList.length > 0 && (
                      <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-navy/10 pt-7 sm:grid-cols-3">
                        <div>
                          <dt className="text-xs font-semibold tracking-wider uppercase text-muted">Specialised Tracks</dt>
                          <dd className="mt-1 text-2xl font-bold text-navy">{catList.length || 3} Programmes</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold tracking-wider uppercase text-muted">Active Batches</dt>
                          <dd className="mt-1 text-2xl font-bold text-navy">{courseList.length} Courses</dd>
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <dt className="text-xs font-semibold tracking-wider uppercase text-muted">Delivery Format</dt>
                          <dd className="mt-1 text-2xl font-bold text-navy">Online & Classroom</dd>
                        </div>
                      </dl>
                    )}
                  </div>

                  {/* Asymmetric Photo Frame */}
                  <div className="relative">
                    <div className="overflow-hidden rounded-3xl border-4 border-white bg-white shadow-goal">
                      <Photo
                        image={images.aboutMain}
                        eager
                        sizes="(min-width: 1024px) 42vw, 100vw"
                        className="aspect-[4/3] w-full"
                      />
                    </div>
                    <div className="mt-4 rounded-2xl border border-line bg-white p-4 shadow-card sm:absolute sm:-bottom-6 sm:left-6 sm:mt-0 sm:max-w-xs">
                      <div className="flex items-start gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-royal">
                          <GraduationCap className="size-5" aria-hidden />
                        </span>
                        <div>
                          <p className="text-sm font-bold text-navy">Concept → Practice → Test</p>
                          <p className="mt-0.5 text-xs text-muted">Every chapter tested and reviewed systematically with faculty mentors.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Brand Storytelling & Philosophy */}
            <section className="wrap py-16 sm:py-20 lg:py-24">
              <div className="grid items-start gap-12 lg:grid-cols-[1.25fr_0.95fr] lg:gap-16">
                <div>
                  <p className="text-xs font-bold tracking-wider uppercase text-royal">Our Story & Belief</p>
                  <h2 className="h-section mt-2">Clarity turns difficult exams into steady habits.</h2>
                  <div className="prose mt-7 text-lg">
                    <Markdown>{s.pages.about}</Markdown>
                  </div>
                </div>

                <div className="space-y-6 lg:sticky lg:top-28">
                  <ImageReveal className="rounded-2xl border border-line shadow-card">
                    <Photo image={images.aboutSecond} sizes="(min-width: 1024px) 38vw, 100vw" className="aspect-[4/3] w-full" />
                  </ImageReveal>

                  <blockquote className="rounded-2xl border border-line bg-mist p-6 sm:p-7">
                    <p className="text-lg leading-relaxed font-medium text-navy">
                      “A student who understands the idea behind a chapter, practises it on enough problems and looks honestly at their mistakes will improve.”
                    </p>
                    <footer className="mt-4 flex items-center gap-2 text-sm font-semibold text-royal">
                      <CheckCircle2 className="size-4" aria-hidden />
                      <span>The Udvexa Academic Promise</span>
                    </footer>
                  </blockquote>
                </div>
              </div>
            </section>

            {/* 3. Mission & Vision Contrast Panels */}
            <section aria-label="Mission and Vision" className="border-y border-line bg-mist py-16 sm:py-20">
              <div className="wrap grid gap-6 lg:grid-cols-2">
                <Reveal className="flex flex-col justify-between rounded-3xl border border-line bg-white p-8 shadow-card sm:p-10">
                  <div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-2 rounded-full bg-tint px-3.5 py-1 text-xs font-bold tracking-wider uppercase text-royal">
                        Our Mission
                      </span>
                      <span className="grid size-11 place-items-center rounded-xl bg-tint text-royal">
                        <Target className="size-5" aria-hidden />
                      </span>
                    </div>
                    <h2 className="mt-5 text-2xl font-bold text-navy sm:text-3xl">
                      Structured, concept-first teaching accessible to every serious learner.
                    </h2>
                    <p className="mt-4 text-lg leading-relaxed text-muted">
                      We combine year-long weekly study plans, disciplined NCERT and problem-solving sessions, regular pattern-accurate mock tests, and approachable doubt support so students always know what to study next and why.
                    </p>
                  </div>
                  <ul className="mt-7 grid gap-2.5 border-t border-line pt-6 text-sm font-medium text-navy sm:grid-cols-2">
                    <li className="flex items-center gap-2"><CheckCircle2 className="size-4 shrink-0 text-royal" aria-hidden />Weekly curriculum milestones</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="size-4 shrink-0 text-royal" aria-hidden />Error analysis after every test</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="size-4 shrink-0 text-royal" aria-hidden />Direct doubt mentorship</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="size-4 shrink-0 text-royal" aria-hidden />Transparent parent updates</li>
                  </ul>
                </Reveal>

                <Reveal delay={0.1} className="goal-grid flex flex-col justify-between rounded-3xl bg-navy p-8 text-white shadow-goal sm:p-10">
                  <div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1 text-xs font-bold tracking-wider uppercase text-amber">
                        Our Vision
                      </span>
                      <span className="grid size-11 place-items-center rounded-xl bg-white/12 text-amber">
                        <Compass className="size-5" aria-hidden />
                      </span>
                    </div>
                    <h2 className="mt-5 text-2xl font-bold !text-white sm:text-3xl">
                      Build calm, independent thinkers ready for IIT, NEET and life beyond exams.
                    </h2>
                    <p className="mt-4 text-lg leading-relaxed text-slate-200">
                      Competitive preparation should never reduce learning to rote tricks. Our vision is an educational ecosystem where every aspirant—from Foundation Classes 6–10 through Class 12 and droppers—builds lasting scientific curiosity alongside exam precision.
                    </p>
                  </div>
                  <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-white/15 pt-6">
                    <span className="text-sm text-slate-300">JEE · NEET · Foundation</span>
                    <Link to="/why-udvexa" className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber hover:underline">
                      Read our teaching philosophy <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  </div>
                </Reveal>
              </div>
            </section>

            {/* 4. Five-Step Learning Methodology */}
            {s.approach.length > 0 && (
              <section className="wrap py-16 sm:py-20 lg:py-24">
                <div className="mb-12 max-w-2xl">
                  <p className="text-xs font-bold tracking-wider uppercase text-royal">Our Methodology</p>
                  <h2 className="h-section mt-2">How every chapter is mastered</h2>
                  <p className="mt-3 text-lg text-muted">
                    Every topic moves through the same disciplined cycle—closing conceptual gaps before moving ahead.
                  </p>
                </div>
                <LearningPath steps={s.approach} />
              </section>
            )}

            {/* 5. Core Values & Why Udvexa */}
            <section className="border-t border-line bg-mist py-16 sm:py-20 lg:py-24">
              <div className="wrap space-y-16">
                <div>
                  <div className="mb-10 max-w-2xl">
                    <p className="text-xs font-bold tracking-wider uppercase text-royal">Core Commitments</p>
                    <h2 className="h-section mt-2">What parents and students can count on</h2>
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                    {VALUES.map(({ icon: Icon, title, text }) => (
                      <div key={title} className="rounded-2xl border border-line bg-white p-6 shadow-xs transition-shadow hover:shadow-card">
                        <span className="grid size-11 place-items-center rounded-xl bg-tint text-royal">
                          <Icon className="size-5" aria-hidden />
                        </span>
                        <h3 className="mt-4 text-lg font-bold text-navy">{title}</h3>
                        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{text}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {s.whyUdvexa.length > 0 && (
                  <div>
                    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-xs font-bold tracking-wider uppercase text-royal">Why Udvexa</p>
                        <h2 className="h-section mt-2">Designed for daily consistency</h2>
                      </div>
                      <Link to="/why-udvexa" className="link">See full learning system</Link>
                    </div>
                    <WhyGrid items={s.whyUdvexa} />
                  </div>
                )}
              </div>
            </section>

            {/* 6. Academic Tracks (Live Categories) */}
            {catList.length > 0 && (
              <section className="wrap py-16 sm:py-20">
                <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold tracking-wider uppercase text-royal">Academic Programmes</p>
                    <h2 className="h-section mt-2">Focused preparation across goals</h2>
                  </div>
                  <Link to="/courses" className="link">Compare all courses</Link>
                </div>
                <div className="grid gap-5 md:grid-cols-3">
                  {catList.map((c) => {
                    const g = goalFor(c);
                    const count = courseList.filter((cr) => cr.category?.slug === c.slug).length;
                    return (
                      <Link
                        key={c.id}
                        to={`/courses/${c.slug}`}
                        className="group flex flex-col justify-between rounded-2xl border border-line bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-royal/40 hover:shadow-card"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: g.accent }}>
                              {g.sticker}
                            </span>
                            {count > 0 && <span className="text-xs font-semibold text-muted">{count} {count === 1 ? 'course' : 'courses'}</span>}
                          </div>
                          <h3 className="mt-4 text-xl font-bold text-navy group-hover:text-royal">{c.name}</h3>
                          <p className="mt-2 text-sm leading-relaxed text-muted">{c.tagline}</p>
                        </div>
                        <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-royal">
                          Explore {c.name} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 7. Real Faculty & Verified Results (Shown only when records exist in DB) */}
            {(facultyList.length > 0 || resultList.length > 0) && (
              <section className="border-t border-line bg-mist py-16 sm:py-20">
                <div className="wrap space-y-16">
                  {facultyList.length > 0 && (
                    <div>
                      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold tracking-wider uppercase text-royal">Our Mentors</p>
                          <h2 className="h-section mt-2">Teachers who guide every batch</h2>
                        </div>
                        <Link to="/faculty" className="link">Meet all faculty</Link>
                      </div>
                      <div className="grid grid-cols-1 gap-x-6 gap-y-10 min-[480px]:grid-cols-2 lg:grid-cols-4">
                        {facultyList.map((f) => <FacultyCard key={f.id} person={f} compact />)}
                      </div>
                    </div>
                  )}

                  {resultList.length > 0 && (
                    <div>
                      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold tracking-wider uppercase text-royal">Verified Outcomes</p>
                          <h2 className="h-section mt-2">Student achievements</h2>
                        </div>
                        <Link to="/results" className="link">See all results</Link>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {resultList.map((a) => (
                          <div key={a.id} className="flex items-center gap-3.5 rounded-2xl border border-line bg-white p-4 shadow-xs">
                            {a.image ? (
                              <img src={a.image} alt={a.studentName} className="size-14 shrink-0 rounded-xl object-cover object-top" />
                            ) : (
                              <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-tint text-royal">
                                <Award className="size-6" aria-hidden />
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-bold text-navy">{a.studentName}</p>
                              <p className="text-sm font-semibold text-royal">{a.result}</p>
                              <p className="truncate text-xs text-muted">{[a.exam, a.year].filter(Boolean).join(' · ')}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 8. Student-Focused Call to Action */}
            <section className="wrap py-16 sm:py-20 lg:py-24">
              <div className="overflow-hidden rounded-3xl bg-navy text-white shadow-goal">
                <div className="grid items-center lg:grid-cols-[1.35fr_0.95fr]">
                  <div className="p-8 sm:p-12 lg:p-14">
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-amber">
                      <BookOpen className="size-3.5" aria-hidden />
                      Start With a Free Demo Class
                    </span>
                    <h2 className="h-section mt-4 !text-white">{s.cta.heading}</h2>
                    <p className="mt-4 max-w-[46ch] text-lg text-slate-200">{s.cta.text}</p>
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
                        to="/courses"
                        className="btn !rounded-xl border border-white/30 bg-transparent text-white hover:bg-white/10"
                      >
                        Browse Courses
                      </Link>
                    </div>
                  </div>
                  <div className="relative min-h-72 self-stretch sm:min-h-80">
                    <Photo image={images.cta} sizes="(min-width: 1024px) 40vw, 100vw" className="absolute inset-0 size-full" />
                  </div>
                </div>
              </div>
            </section>
          </div>
        );
      }}
    </Loaded>
  );
}
