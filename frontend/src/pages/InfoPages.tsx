import Markdown from 'react-markdown';
import { ArrowRight, BookOpen, Clock, Home, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EnquiryForm } from '@/components/EnquiryForm';
import { SocialLinks } from '@/components/SocialLinks';
import { FacultyCard } from '@/components/FacultyCard';
import { ImageReveal } from '@/components/motion';
import { Photo } from '@/components/ui/Photo';
import { images } from '@/config/images';
import { FinalCta, LearningPath, WhyGrid } from '@/components/home/Sections';
import { PageHeader, SectionHeading } from '@/components/ui/Section';
import { Loaded, Notice, PageSpinner } from '@/components/ui/States';
import { useEnquiry } from '@/context/EnquiryContext';
import { useFaculty, useSite } from '@/hooks/queries';
import { useSeo } from '@/seo/useSeo';
import { whatsappLink } from '@/utils/format';

export { AboutPage } from './AboutPage';
export { ResultsPage } from './ResultsPage';

export function WhyPage() {
  useSeo('/why-udvexa');
  const site = useSite();
  return (
    <>
      <PageHeader title="Why students choose Udvexa" text="Good preparation is a system: clear teaching, steady practice, honest testing and someone to guide you through it." crumbs={[{ label: 'Why Udvexa' }]} />
      <Loaded query={site} loading={<PageSpinner />}>
        {(s) => (
          <>
            <section className="wrap grid gap-x-16 gap-y-10 pb-24 lg:grid-cols-[1.35fr_1fr]"><WhyGrid items={s.whyUdvexa} /><ImageReveal className="rounded-md max-lg:h-72"><Photo image={images.why} className="size-full" /></ImageReveal></section>
            <section className="bg-mist"><div className="wrap section"><SectionHeading title="Our learning approach" text="Every chapter goes through the same five steps, and each round starts a little higher." /><LearningPath steps={s.approach} /></div></section>
            <section className="wrap section"><FinalCta cta={s.cta} /></section>
          </>
        )}
      </Loaded>
    </>
  );
}

export function FacultyPage() {
  useSeo('/faculty');
  const query = useFaculty();
  const enquire = useEnquiry();
  return (
    <>
      <PageHeader title="Our faculty" text="The teachers behind every Udvexa class." crumbs={[{ label: 'Our faculty' }]} />
      <div className="wrap pb-28">
        <Loaded query={query}>
          {(items) => items.length === 0 ? (
            <Notice title="Faculty profiles are being added" action={<button type="button" className="btn btn-primary" onClick={() => enquire({ type: 'demo' })}>Book a Free Demo</button>}>The best way to judge a teacher is to sit in their class. Book a demo and see for yourself.</Notice>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-12 min-[480px]:grid-cols-2 lg:grid-cols-4">{items.map((f) => <FacultyCard key={f.id} person={f} />)}</div>
          )}
        </Loaded>
      </div>
    </>
  );
}

export function ContactPage() {
  useSeo('/contact');
  const site = useSite().data;
  const c = site?.contact;
  const rows = c ? [
    { icon: Mail, label: 'Email', body: [c.email, c.altEmail].filter(Boolean).map((e) => <a key={e} href={`mailto:${e}`} className="block break-all transition-colors hover:text-royal">{e}</a>), show: true },
    { icon: Phone, label: 'Phone', body: <a href={`tel:${c.phone.replace(/\s/g, '')}`} className="transition-colors hover:text-royal">{c.phone}</a>, show: c.phone },
    { icon: MessageCircle, label: 'WhatsApp', body: <a href={whatsappLink(c.whatsapp, 'Hello Udvexa, I have a question.')} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-royal">Start a chat</a>, show: c.whatsapp },
    { icon: MapPin, label: 'Address', body: <span className="whitespace-pre-line">{c.address}</span>, show: c.address },
    { icon: Clock, label: 'Hours', body: c.hours, show: c.hours },
  ].filter((r) => r.show) : [];
  return (
    <div className="bg-white">
      <div className="hero-warm border-b border-line pb-4">
        <PageHeader title="Talk to us" text="Ask about a course, book a demo class, or tell us where you are stuck. We will call you back." crumbs={[{ label: 'Contact' }]} />
      </div>
      <div className="wrap py-12 sm:py-16 lg:py-20">
        <div className="grid items-start gap-10 lg:grid-cols-[1.4fr_0.95fr] lg:gap-14">
          <section
            aria-label="Enquiry form"
            className="relative rounded-2xl border border-line bg-white p-6 shadow-sheet sm:p-9 lg:p-10 [&_label]:text-sm [&_label]:font-semibold [&_legend]:mb-2.5 [&_legend]:text-sm [&_legend]:font-semibold [&_input.input]:rounded-xl [&_input.input]:bg-mist/50 [&_input.input:focus]:bg-white [&_select.input]:rounded-xl [&_select.input]:bg-mist/50 [&_select.input:focus]:bg-white [&_textarea.input]:rounded-xl [&_textarea.input]:bg-mist/50 [&_textarea.input:focus]:bg-white [&_fieldset>div]:gap-3 [&_fieldset_label]:rounded-xl [&_fieldset_label]:border [&_fieldset_label]:border-line [&_fieldset_label]:bg-mist/50 [&_fieldset_label]:px-4 [&_fieldset_label]:py-2.5 [&_fieldset_label]:text-sm [&_fieldset_label]:font-medium [&_fieldset_label]:text-navy [&_fieldset_label]:transition-colors [&_fieldset_label:hover]:border-royal/40 [&_fieldset_label:has(:checked)]:border-royal [&_fieldset_label:has(:checked)]:bg-tint [&_fieldset_label:has(:checked)]:font-semibold [&_fieldset_label:has(:checked)]:text-royal [&_form>button]:!min-h-[50px] [&_form>button]:!rounded-xl [&_form>button]:text-base [&_form>button]:shadow-[0_10px_22px_-10px_rgba(36,79,197,0.55)]"
          >
            <EnquiryForm type="contact" />
          </section>

          <aside className="rounded-2xl border border-line bg-mist p-6 sm:p-8 lg:sticky lg:top-28">
            <dl className="space-y-3.5">
              {rows.map(({ icon: Icon, label, body }) => (
                <div key={label} className="flex items-start gap-4 rounded-xl border border-line/80 bg-white p-4 transition-colors hover:border-royal/30">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-royal">
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <dt className="text-xs font-bold tracking-wider uppercase text-muted">{label}</dt>
                    <dd className="mt-1 space-y-1 text-[1.0625rem] leading-snug font-semibold text-navy">{body}</dd>
                  </div>
                </div>
              ))}
            </dl>
            {site && (
              <div className="mt-7 border-t border-line pt-6 [&_a]:rounded-xl [&_a]:bg-white">
                <p className="mb-3.5 text-xs font-bold tracking-wider uppercase text-muted">Follow Udvexa</p>
                <SocialLinks social={site.social} />
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function LegalPage({ title, field }: { title: string; field: 'privacy' | 'terms' }) {
  const site = useSite();
  return (
    <>
      <PageHeader title={title} crumbs={[{ label: title }]} />
      <div className="wrap pb-28"><Loaded query={site} loading={<PageSpinner />}>{(s) => <div className="prose"><Markdown>{s.pages[field]}</Markdown></div>}</Loaded></div>
    </>
  );
}
export function PrivacyPage() { useSeo('/privacy-policy'); return <LegalPage title="Privacy policy" field="privacy" />; }
export function TermsPage() { useSeo('/terms'); return <LegalPage title="Terms and conditions" field="terms" />; }

export function NotFoundPage() {
  useSeo({ title: 'Page not found | Udvexa', noindex: true });
  return (
    <section
      aria-labelledby="not-found-title"
      className="relative overflow-hidden py-14 sm:py-20 lg:py-24"
      style={{
        background:
          'radial-gradient(46rem 28rem at 0% 10%, rgba(167, 139, 250, 0.16), transparent 65%), radial-gradient(44rem 30rem at 100% 85%, rgba(196, 181, 253, 0.24), transparent 68%), linear-gradient(180deg, #FAF8FF 0%, #FFFFFF 55%, #F6F3FF 100%)',
      }}
    >
      <div className="wrap relative grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#DDD6FE] bg-[#F3E8FF]/85 px-4 py-1.5 text-sm font-semibold text-[#6D28D9]">
            404 • Page Not Found
          </span>
          <h1
            id="not-found-title"
            className="mt-5 text-[2.4rem] font-extrabold leading-[1.08] tracking-tight text-[#17151E] sm:text-[3.25rem]"
          >
            Oops! This Page
            <br />
            Isn’t{' '}
            <span className="bg-gradient-to-r from-[#6D28D9] to-[#9333EA] bg-clip-text text-transparent">
              Available
            </span>
          </h1>
          <p className="mt-5 max-w-[42ch] text-lg leading-relaxed text-[#5F5B6B]">
            The page you’re looking for might have been moved, renamed, or no longer exists.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Link
              to="/courses"
              className="btn-go inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] px-6 py-3 font-semibold text-white shadow-[0_12px_26px_-10px_rgba(109,40,217,0.6)] transition-all hover:-translate-y-0.5 hover:brightness-110"
            >
              <BookOpen className="size-[18px]" aria-hidden />
              <span>Explore Courses</span>
              <ArrowRight className="size-[18px]" aria-hidden />
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-white px-6 py-3 font-semibold text-[#1E293B] shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#C4B5FD] hover:bg-[#FAF8FF]"
            >
              <Home className="size-[18px]" aria-hidden />
              <span>Go to Home</span>
            </Link>
          </div>
        </div>

        <div className="flex justify-center lg:justify-end">
          <img
            src={images.notFound.src}
            alt={images.notFound.alt}
            className="w-full max-w-[560px] select-none mix-blend-multiply"
          />
        </div>
      </div>
    </section>
  );
}
