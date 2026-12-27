import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download } from 'lucide-react';
import type { TestResultsReport } from '@/shared';
import { get } from '@/api/client';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { AdminHeader, Badge, Panel } from './ui';

const when = (d: string | null) => (d ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '');

/** Spreadsheet-safe CSV: quotes every cell and defuses formulas. */
function downloadCsv(report: TestResultsReport) {
  const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const head = ['Rank', 'Name', 'Roll number', 'Class', 'Email', 'Score', 'Out of', 'Percent', 'Right', 'Wrong', 'Not answered', 'Minutes', 'Submitted'];
  const rows = report.rows.map((r) => [r.rank, r.name, r.rollNumber, r.className, r.email, r.score, r.total, r.percent, r.correct, r.wrong, r.skipped, r.minutes, when(r.submittedAt)]);
  const blob = new Blob([[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${report.test.title.replace(/[^\w]+/g, '-')}-results.csv` });
  a.click();
  URL.revokeObjectURL(a.href);
}

export function TestResultsPage() {
  const { id } = useParams();
  const query = useQuery({ queryKey: ['admin', 'test-results', id], queryFn: () => get<TestResultsReport>(`/admin/lessons/${id}/results`) });
  return (
    <div>
      <Link to="/admin/results" className="mb-4 inline-flex items-center gap-1.5 text-sm" style={{ color: 'var(--a-muted)' }}>
        <ArrowLeft className="size-4" aria-hidden />Back to Results
      </Link>
      <Loaded query={query} loading={<Skeleton className="h-64 bg-white/5" />}>
        {(r) => (
          <>
            <AdminHeader title={`${r.test.title}: Results`} subtitle={[r.test.course, when(r.test.startsAt), `${r.test.questions} questions`, `out of ${r.test.total}`].filter(Boolean).join(' · ')}>
              {r.rows.length > 0 && (
                <button type="button" className="a-btn-ghost inline-flex items-center gap-2 px-4 py-2 text-sm" onClick={() => downloadCsv(r)}>
                  <Download className="size-4" aria-hidden />Download CSV
                </button>
              )}
            </AdminHeader>
            <div className="mb-6 grid gap-4 sm:grid-cols-3">
              {([['Submitted', r.rows.length], ['Average', r.average === null ? '–' : `${r.average}%`], ['Still writing', r.inProgress]] as const).map(([k, v]) => (
                <Panel key={k} className="p-5"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>{k}</p><p className="mt-1 text-3xl font-bold tabular-nums">{v}</p></Panel>
              ))}
            </div>
            {r.rows.length === 0 ? <Notice title="No one has submitted this test yet">Results appear here as students submit.</Notice> : (
              <Panel className="overflow-x-auto">
                <table className="w-full min-w-[52rem] text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                      {['Rank', 'Student', 'Roll number', 'Class', 'Score', 'Right / wrong / blank', 'Time', 'Submitted'].map((h) => (
                        <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {r.rows.map((row) => (
                      <tr key={row.email} className="hover:bg-white/[0.03]">
                        <td className="px-4 py-3">{row.rank <= 3 ? <Badge tone={row.rank === 1 ? 'amber' : 'purple'}>#{row.rank}</Badge> : `#${row.rank}`}</td>
                        <td className="px-4 py-3"><span className="block font-medium">{row.name}</span><span className="text-xs" style={{ color: 'var(--a-muted)' }}>{row.email}</span></td>
                        <td className="px-4 py-3 tabular-nums">{row.rollNumber}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{row.className}</td>
                        <td className="px-4 py-3 tabular-nums"><strong>{row.score}</strong>/{row.total} <span style={{ color: 'var(--a-muted)' }}>({row.percent}%)</span></td>
                        <td className="px-4 py-3 tabular-nums">{row.correct} / {row.wrong} / {row.skipped}</td>
                        <td className="px-4 py-3 whitespace-nowrap tabular-nums">{row.minutes} min</td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs">{when(row.submittedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}
