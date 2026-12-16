'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, switchPortal } from '@/services/apiClient';

const labels = { ambassador:'Campus Ambassador', admin:'Admin' };
const messages = {
  pending:'Your application is currently under review. You have already submitted an application for this role.',
  approved:'Your application has been approved. Log in to this portal with your existing credentials.',
  rejected:'Your application was rejected. You can only apply once for this role.',
  revoked:'Your access has been revoked. You can no longer access this portal or reapply.',
};
const button = 'inline-block rounded-full bg-[#009689] px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50';
function useAccess() {
  const [state,set] = useState({});
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const user = await apiFetch('/auth/me');
        const rows = user.role === 'student' ? await apiFetch('/role-applications/me') : [];
        if (live) set({ user, rows });
      } catch (e) {
        if (live) set({ error:e.status === 401 ? 'Please log in as a Student.' : e.message });
      }
    }
    load();
    return () => { live = false; };
  },[]);
  return state;
}
function findRole({ user,rows },role) {
  return rows.find(row => row.requestedRole === role) || (user.roles.includes(role) ? {status:'approved'} : null);
}
export function RoleApplication({role}) {
  const access = useAccess();
  const [reason,setReason] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [sent,setSent] = useState(null);
  const label = labels[role];
  const {user} = access;
  if (!user && !access.error) return <p role="status">Loading portal access…</p>;
  if (user?.role !== 'student') return <div className="space-y-5 py-8 text-center">
    <p>{access.error || (user.role === 'company' ? 'Company accounts cannot apply for individual roles.' : 'Use your Student session to apply.')}</p>
    <Link className={button} href={'/login?role=student&apply=' + role}>Log in as Student</Link>
  </div>;
  const row = sent || findRole(access,role);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { setSent(await apiFetch('/role-applications/' + role,'POST',{reason})); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <form className="space-y-5 py-5 text-sm text-gray-800" onSubmit={submit}>
    <h2 className="text-2xl text-center font-bold">{label} Access Application</h2>
    <p>You must have a verified Student account and completed profile to apply. You can apply only once.</p>
    <label className="block font-semibold">Email Address
      <input className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 p-3" readOnly value={user.email}/>
    </label>
    {row ? <div role="status" className="rounded-xl bg-teal-50 p-4 break-words">
      <strong className="capitalize">{sent ? 'Application submitted successfully' : row.status}</strong>
      <p>{messages[row.status]}</p><p>{row.rejectionReason || row.revocationReason}</p>
    </div> : <>
      <label className="block font-semibold">Why do you want to become {role === 'admin' ? 'an' : 'a'} {label}?
        <textarea className="mt-2 w-full rounded-xl border border-gray-200 p-3 font-normal" required minLength={10}
          maxLength={1000} rows={4} value={reason} onChange={e => setReason(e.target.value)}/>
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <Link href="/profile" className="block text-teal-700">View Student profile</Link>
      <button className={button + ' w-full'} disabled={busy || reason.trim().length < 10}>{busy ? 'Submitting…' : 'Submit Application'}</button>
    </>}
  </form>;
}

export function MyRoles() {
  const access = useAccess();
  const [error,setError] = useState('');
  if (access.user?.role !== 'student') return <p>{access.error || 'Student login required.'}</p>;
  return <section className="rounded-2xl border border-gray-100 bg-white px-6 py-4 shadow-sm">
    <h2 className="text-lg font-bold">My Roles</h2>
    <p className="py-3 text-sm">Student · Active</p>
    {Object.entries(labels).map(([role,label]) => {
      const status = findRole(access,role)?.status;
      return <div key={role} className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 py-3 text-sm">
        <p>{label} · <span className="capitalize">{status || 'Not Applied'}</span></p>
        {status === 'approved' ? <button className={button} onClick={() => switchPortal(role).catch(e => setError(e.message))}>Access Portal</button>
          : <Link className="font-semibold text-teal-700" href={'/signup?role=' + role}>
            {!status ? 'Apply for Access' : status === 'rejected' ? 'View Rejection Reason' : 'View Application Status'}
          </Link>}
      </div>;
    })}
    {error && <p role="alert">{error}</p>}
    <Link className="text-sm text-teal-700" href="/forgot-password">Set or reset your shared password</Link>
  </section>;
}
