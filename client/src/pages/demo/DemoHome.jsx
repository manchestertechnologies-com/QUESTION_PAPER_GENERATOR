// A college's demo home: how many NEET, JEE and CET papers are left, and the papers it has made.
import { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ChevronRight } from 'lucide-react';
import api from '../../api';
import { AuthContext } from '../../context/AuthContext';
import { listExams, errorText } from '../../papers/paperApi';
import { DEMO_KINDS, EXAM_TYPES, KIND_STYLE } from '../../papers/examTypes';
import { Btn, Loading, ErrorBox, ProgressBar, fmtDate } from '../../papers/ui';
import DemoShell from './DemoShell';

export default function DemoHome() {
    const { user } = useContext(AuthContext);
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [err, setErr] = useState('');
    const load = () => Promise.all([api.get('/api/demo/usage'), listExams()])
        .then(([u, papers]) => { setData({ ...u.data, papers }); setErr(''); })
        .catch(e => setErr(errorText(e, 'Could not load your papers.')));
    useEffect(() => { load(); }, []);

    return (
        <DemoShell title={user?.name || 'College'} subtitle="Question paper demo · Manchester Technologies">
            {err && <ErrorBox text={err} onRetry={load} />}
            {!data && !err && <Loading text="Loading your papers…" />}
            {data && (
                <>
                    <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        {DEMO_KINDS.map(k => {
                            const left = Math.max(0, data.limit - data.used[k]);
                            return (
                                <div key={k} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                    <h2 className="text-xl font-bold text-slate-900">{EXAM_TYPES[k].label}</h2>
                                    <p className="text-sm text-slate-500">{EXAM_TYPES[k].blurb}</p>
                                    <p className="mb-4 mt-3 text-sm font-semibold text-slate-700">{left ? `${left} of ${data.limit} papers left` : `All ${data.limit} papers made`}</p>
                                    <Btn className="w-full" disabled={!left} onClick={() => navigate(`/papers/new/${k}`)}><Plus className="h-4 w-4" />Create {EXAM_TYPES[k].label} paper</Btn>
                                </div>
                            );
                        })}
                    </section>
                    <section>
                        <h2 className="mb-2 font-bold text-slate-900">Your papers</h2>
                        {data.papers.length === 0
                            ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No papers yet. Create your first one above.</p>
                            : (
                                <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                                    {data.papers.map(p => (
                                        <button key={p.id} type="button" onClick={() => navigate(`/papers/${p.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                                            <span className={`w-14 shrink-0 rounded-full border px-2 py-0.5 text-center text-xs font-bold ${KIND_STYLE[p.kind]?.chip || ''}`}>{p.kind}</span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-semibold text-slate-900">{p.name}</span>
                                                <span className="block text-xs text-slate-500">{fmtDate(p.examDate)} · {p.done} of {p.target} questions</span>
                                            </span>
                                            <span className="hidden w-28 sm:block"><ProgressBar value={p.percent} /></span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                                        </button>
                                    ))}
                                </div>
                            )}
                    </section>
                </>
            )}
        </DemoShell>
    );
}
