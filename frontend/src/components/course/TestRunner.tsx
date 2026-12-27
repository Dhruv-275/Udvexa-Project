import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Clock, Lock, LogIn, X } from 'lucide-react';
import type { Lesson, TestAnswerValue, TestResult, TestSession } from '@/shared';
import { messageOf, statusOf } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { contentService } from '@/services/content';

const LETTERS = ['A', 'B', 'C', 'D'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const isAnswered = (val: TestAnswerValue) =>
  Array.isArray(val) ? val.length > 0 : val !== null && val !== undefined && String(val).trim() !== '';

function Paper({ slug, lesson, session, onResult }: { slug: string; lesson: Lesson; session: Extract<TestSession, { status: 'open' }>; onResult: (r: TestResult) => void }) {
  const [answers, setAnswers] = useState<TestAnswerValue[]>(session.answers);
  const [at, setAt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const deadline = useRef(Date.now() + session.secondsLeft * 1000);
  const [left, setLeft] = useState(session.secondsLeft);
  const latest = useRef(answers);
  latest.current = answers;

  const submit = async () => {
    if (sending) return;
    setSending(true); setError('');
    try {
      const done = await contentService.submitTest(slug, lesson.id, latest.current);
      if (done.status === 'submitted') onResult(done.result);
    } catch (e) { setError(messageOf(e)); setSending(false); }
  };

  useEffect(() => {
    const tick = setInterval(() => {
      const s = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { clearInterval(tick); void submit(); }
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => { contentService.saveAnswers(slug, lesson.id, answers).catch(() => undefined); }, 800);
    return () => clearTimeout(t);
  }, [answers]);

  const q = session.questions[at];
  const qType = q.type ?? 'mcq';
  const answered = answers.filter(isAnswered).length;
  const pick = (val: TestAnswerValue) => setAnswers((a) => a.map((v, i) => (i === at ? val : v)));
  const toggleMulti = (o: number) => {
    const prev = Array.isArray(answers[at]) ? (answers[at] as number[]) : [];
    const next = prev.includes(o) ? prev.filter((x) => x !== o) : [...prev, o].sort((a, b) => a - b);
    pick(next.length ? next : null);
  };

  return (
    <div>
      <div className="sticky -top-6 z-10 -mx-6 mb-5 flex flex-wrap items-center justify-between gap-3 border-y border-line bg-white px-6 py-3 sm:-top-8 sm:-mx-8 sm:px-8">
        <p className="font-semibold text-navy">Question {at + 1} of {session.questions.length}</p>
        <p className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold tabular-nums ${left < 300 ? 'bg-[#fee2e2] text-[#b91c1c]' : 'bg-mist text-navy'}`} role="timer" aria-label="Time left"><Clock className="size-4" aria-hidden />{clock(left)}</p>
        <button type="button" className="btn btn-primary btn-sm !rounded-lg" disabled={sending} onClick={() => setConfirming(true)}>Submit test</button>
      </div>

      {confirming ? (
        <div className="rounded-2xl bg-mist p-6 text-center">
          <p className="text-lg font-semibold text-navy">You have answered {answered} of {session.questions.length} questions.</p>
          <p className="mt-1 text-muted">You cannot change your answers after you submit.</p>
          {error && <p className="mt-3 text-danger">{error}</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" className="btn btn-primary !rounded-xl" disabled={sending} onClick={submit}>{sending ? 'Submitting' : 'Submit now'}</button>
            <button type="button" className="btn btn-outline !rounded-xl" disabled={sending} onClick={() => setConfirming(false)}>Keep going</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            <span>{qType === 'multiple' ? 'Multiple correct' : qType === 'numerical' ? 'Numerical answer' : 'Single choice'}</span>
          </div>
          <p className="mt-1.5 text-lg whitespace-pre-wrap text-navy">{q.text}</p>
          {q.imageUrl && <img src={q.imageUrl} alt={`Question ${at + 1}`} className="mt-3 max-h-64 rounded-xl border border-line object-contain" />}

          {qType === 'numerical' ? (
            <div className="mt-5">
              <label className="mb-1.5 block text-sm font-medium text-navy">Enter numerical value</label>
              <input
                type="text"
                inputMode="decimal"
                value={typeof answers[at] === 'number' || typeof answers[at] === 'string' ? String(answers[at]) : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '') { pick(null); return; }
                  pick(v);
                }}
                placeholder="Type your numerical answer"
                className="w-full max-w-xs rounded-xl border-2 border-line px-4 py-3 text-lg text-navy focus:border-royal focus:outline-none"
              />
            </div>
          ) : (
            <div role={qType === 'multiple' ? 'group' : 'radiogroup'} aria-label={`Options for question ${at + 1}`} className="mt-5 space-y-2.5">
              {q.options.map((text, o) => {
                const on = qType === 'multiple'
                  ? Array.isArray(answers[at]) && (answers[at] as number[]).includes(o)
                  : answers[at] === o;
                return (
                  <button key={o} type="button" role={qType === 'multiple' ? 'checkbox' : 'radio'} aria-checked={on}
                    onClick={() => (qType === 'multiple' ? toggleMulti(o) : pick(o))}
                    className={`flex w-full items-start gap-3 rounded-xl border-2 p-3.5 text-left transition-colors ${on ? 'border-royal bg-[#eef2ff]' : 'border-line hover:border-royal/40'}`}>
                    <span className={`grid size-7 shrink-0 place-items-center ${qType === 'multiple' ? 'rounded-md' : 'rounded-full'} text-sm font-bold ${on ? 'bg-royal text-white' : 'bg-slate-100 text-navy'}`}>{LETTERS[o] ?? o + 1}</span>
                    <span className="pt-0.5 whitespace-pre-wrap">{text}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="btn btn-outline btn-sm !rounded-lg" disabled={at === 0} onClick={() => setAt(at - 1)}><ChevronLeft className="size-4" aria-hidden />Previous</button>
            {isAnswered(answers[at]) && <button type="button" className="link text-[0.9375rem]" onClick={() => pick(null)}>Clear answer</button>}
            {at < session.questions.length - 1
              ? <button type="button" className="btn btn-primary btn-sm !rounded-lg" onClick={() => setAt(at + 1)}>Next<ChevronRight className="size-4" aria-hidden /></button>
              : <button type="button" className="btn btn-primary btn-sm !rounded-lg" onClick={() => setConfirming(true)}>Finish</button>}
          </div>
          <div className="mt-7 border-t border-line pt-5">
            <p className="mb-2.5 text-[0.9375rem] text-muted">{answered} answered · {session.questions.length - answered} left · +{session.marksCorrect} right{session.marksWrong ? `, −${session.marksWrong} wrong` : ''}</p>
            <div className="flex flex-wrap gap-1.5">
              {session.questions.map((_, i) => (
                <button key={i} type="button" aria-label={`Go to question ${i + 1}${isAnswered(answers[i]) ? ', answered' : ''}`} onClick={() => setAt(i)}
                  className={`size-9 rounded-lg text-sm font-semibold ${isAnswered(answers[i]) ? 'bg-navy text-white' : 'bg-slate-100 text-navy'} ${i === at ? 'ring-2 ring-royal ring-offset-2' : ''}`}>{i + 1}</button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Result({ result }: { result: TestResult }) {
  if (result.pendingPublication) {
    return (
      <div className="rounded-2xl bg-mist p-6 text-center">
        <Clock className="mx-auto size-10 text-royal" aria-hidden />
        <h3 className="mt-3 !text-xl text-navy">Test submitted</h3>
        <p className="mt-2 text-muted">Your answers have been recorded safely. Detailed scores and answer key will appear here once published by your faculty.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="rounded-2xl bg-navy p-6 text-white">
        <p className="text-slate-300">Your score</p>
        <p className="text-[2.5rem] leading-tight font-bold">{result.score} <span className="text-2xl font-medium text-slate-300">/ {result.total}</span></p>
        <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
          {([['Right', result.correct, 'text-[#86efac]'], ['Wrong', result.wrong, 'text-[#fca5a5]'], ['Not answered', result.skipped, 'text-slate-200']] as const).map(([k, v, c]) => (
            <div key={k} className="rounded-xl bg-white/10 py-2.5"><dd className={`text-2xl font-bold ${c}`}>{v}</dd><dt className="text-sm text-slate-300">{k}</dt></div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-slate-300">+{result.marksCorrect} for each right answer{result.marksWrong ? `, −${result.marksWrong} for each wrong one` : ''}.</p>
      </div>
      <h3 className="mt-7 mb-3 !text-lg">Answers</h3>
      <ol className="space-y-4">
        {result.questions.map((q, i) => {
          const qType = q.type ?? 'mcq';
          const yoursEmpty = !isAnswered(q.yours);
          return (
            <li key={i} className="rounded-2xl border border-line p-4">
              <p className="font-semibold whitespace-pre-wrap text-navy"><span className="text-muted">{i + 1}. </span>{q.text}</p>
              {yoursEmpty && <p className="mt-1 text-sm font-semibold text-muted">Not answered</p>}
              {qType === 'numerical' ? (
                <div className="mt-3 space-y-1 text-sm">
                  <p>Your answer: <span className="font-semibold text-navy">{yoursEmpty ? '—' : String(q.yours)}</span></p>
                  <p>Correct answer: <span className="font-semibold text-[#14532d]">{q.numericalAnswer ?? q.answer ?? '—'}</span></p>
                </div>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {q.options.map((text, o) => {
                    const right = qType === 'multiple'
                      ? (q.correctAnswers ?? []).includes(o)
                      : o === q.answer;
                    const picked = qType === 'multiple'
                      ? Array.isArray(q.yours) && q.yours.includes(o)
                      : o === q.yours;
                    const wrongPick = picked && !right;
                    return (
                      <li key={o} className={`flex items-start gap-2.5 rounded-lg px-3 py-2 ${right ? 'bg-[#dcfce7] text-[#14532d]' : wrongPick ? 'bg-[#fee2e2] text-[#7f1d1d]' : ''}`}>
                        <span className="font-semibold">{LETTERS[o] ?? o + 1}</span><span className="flex-1 whitespace-pre-wrap">{text}</span>
                        {right && <Check className="size-5 shrink-0" aria-label="Right answer" />}
                        {wrongPick && <X className="size-5 shrink-0" aria-label="Your answer" />}
                        {right && picked && <span className="sr-only">Your answer</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {q.explanation && <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-[0.9375rem] whitespace-pre-wrap"><span className="font-semibold text-navy">Explanation: </span>{q.explanation}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Opens a test: asks visitors to log in, then gives the paper with a timer, or the result once submitted. */
export function TestRunner({ slug, lesson, onClose }: { slug: string; lesson: Lesson | null; onClose: () => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const client = useQueryClient();
  const [session, setSession] = useState<TestSession | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    setSession(null); setError(null);
    if (!lesson || !user) return;
    let current = true;
    contentService.startTest(slug, lesson.id).then((s) => current && setSession(s), (e) => current && setError(e));
    return () => { current = false; };
  }, [lesson?.id, user?.id]);
  const close = () => { client.invalidateQueries({ queryKey: ['lessons', slug] }); onClose(); };
  const blocked = !user || error;
  return (
    <Modal wide open={Boolean(lesson)} title={lesson?.title ?? ''} onClose={close}>
      {lesson && (
        <>
          <p className="-mt-3 mb-5 text-muted">{[lesson.subject, lesson.chapter, `${lesson.questionCount} questions`, `${lesson.durationMinutes} min`].filter(Boolean).join(' · ')}</p>
          {blocked ? (
            <div className="rounded-2xl bg-slate-100 p-8 text-center">
              <Lock className="mx-auto size-9 text-slate-400" aria-hidden />
              <p className="mt-3 text-lg font-semibold text-navy">{!user ? 'Log in to take this test.' : messageOf(error)}</p>
              {!user && <p className="mt-1 text-muted">Only enrolled students can attempt this test.</p>}
              {(!user || statusOf(error) === 401) && <Link to="/student/login" state={{ from: pathname }} onClick={onClose} className="btn btn-primary mt-5 !rounded-xl"><LogIn className="size-[18px]" aria-hidden />Student log in</Link>}
            </div>
          ) : !session ? <Skeleton className="h-72 w-full rounded-2xl" />
            : session.status === 'submitted' ? <Result result={session.result} />
              : <Paper slug={slug} lesson={lesson} session={session} onResult={(result) => { setSession({ status: 'submitted', result }); client.invalidateQueries({ queryKey: ['lessons', slug] }); }} />}
        </>
      )}
    </Modal>
  );
}
