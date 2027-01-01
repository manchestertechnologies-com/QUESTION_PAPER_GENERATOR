// The demo administrator's only screen: give a college a demo account (name, e-mail, password) and see the ones already given.
import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import api from '../../api';
import { errorText } from '../../papers/paperApi';
import { Btn, Loading, ErrorBox, fmtDate } from '../../papers/ui';
import { DEMO_KINDS } from '../../papers/examTypes';
import DemoShell from './DemoShell';

const EMPTY = { name: '', email: '', password: '' };
const field = 'mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-indigo-500 focus:outline-none';

export default function DemoAdmin() {
    const [form, setForm] = useState(EMPTY);
    const [data, setData] = useState(null);
    const [loadErr, setLoadErr] = useState('');
    const [err, setErr] = useState('');
    const [done, setDone] = useState('');
    const [busy, setBusy] = useState(false);

    const load = () => api.get('/api/demo/colleges')
        .then(r => { setData(r.data); setLoadErr(''); })
        .catch(e => setLoadErr(errorText(e, 'Could not load the college accounts.')));
    useEffect(() => { load(); }, []);

    const set = (k) => (e) => { setForm(f => ({ ...f, [k]: e.target.value })); setDone(''); };
    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setErr(''); setDone('');
        try {
            const r = await api.post('/api/demo/colleges', form);
            setDone(`Account created. ${r.data.name} can now sign in with ${r.data.email} and the password you set.`);
            setForm(EMPTY);
            load();
        } catch (ex) {
            setErr(errorText(ex, 'Could not create the account.'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <DemoShell title="College demo accounts" subtitle="Manchester Technologies · Demo admin">
            <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-slate-900">New college</h2>
                <p className="mb-4 text-sm text-slate-500">The college can make {data?.limit ?? 4} papers each of NEET, JEE and CET.</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <label className="block text-sm font-semibold text-slate-700">College name
                        <input required maxLength={200} autoComplete="off" value={form.name} onChange={set('name')} className={field} />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">College e-mail
                        <input required type="email" maxLength={200} autoComplete="off" value={form.email} onChange={set('email')} className={field} />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">Password
                        <input required minLength={8} maxLength={72} autoComplete="off" value={form.password} onChange={set('password')} className={field} placeholder="At least 8 characters" />
                    </label>
                </div>
                {err && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{err}</p>}
                {done && <p role="status" className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{done}</p>}
                <div className="mt-4 flex justify-end"><Btn type="submit" busy={busy} className="px-6">Create</Btn></div>
            </form>

            <section>
                <h2 className="mb-2 font-bold text-slate-900">Colleges{data ? ` (${data.colleges.length})` : ''}</h2>
                {loadErr && <ErrorBox text={loadErr} onRetry={load} />}
                {!data && !loadErr && <Loading />}
                {data && data.colleges.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No college accounts yet.</p>}
                {data && data.colleges.length > 0 && (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-left text-slate-500">
                                    <th className="px-4 py-3 font-semibold">College</th>
                                    <th className="px-4 py-3 font-semibold">E-mail</th>
                                    <th className="px-4 py-3 font-semibold">Created</th>
                                    {DEMO_KINDS.map(k => <th key={k} className="px-3 py-3 text-center font-semibold">{k}</th>)}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {data.colleges.map(c => (
                                    <tr key={c.id}>
                                        <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                                        <td className="px-4 py-3 text-slate-600">{c.email}</td>
                                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">{fmtDate(c.createdAt)}</td>
                                        {DEMO_KINDS.map(k => <td key={k} className="px-3 py-3 text-center tabular-nums text-slate-700">{c.used[k]}/{data.limit}</td>)}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </DemoShell>
    );
}
