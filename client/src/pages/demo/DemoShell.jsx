import { useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { Btn } from '../../papers/ui';

/** Plain page frame of the demo screens: logo, whose page it is, sign out. No menu, as there is nowhere else to go. */
export default function DemoShell({ title, subtitle, children }) {
    const { logout } = useContext(AuthContext);
    const navigate = useNavigate();
    const signOut = async () => { await logout(); navigate('/', { replace: true }); };
    return (
        <div className="min-h-screen bg-slate-50">
            <header className="border-b border-slate-200 bg-white">
                <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
                    <img src="/logo.png" alt="Manchester Technologies" className="h-10 w-10 shrink-0 rounded-xl object-contain" />
                    <div className="min-w-0 flex-1">
                        <h1 className="truncate text-lg font-bold text-slate-900">{title}</h1>
                        <p className="truncate text-xs text-slate-500">{subtitle}</p>
                    </div>
                    <Btn kind="light" onClick={signOut}><LogOut className="h-4 w-4" />Sign out</Btn>
                </div>
            </header>
            <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">{children}</main>
        </div>
    );
}
