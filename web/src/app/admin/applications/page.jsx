'use client';

import { useState, useEffect } from 'react';
import DashboardSidebar from '@/components/DashboardSidebar';
import DashboardHeader from '@/components/DashboardHeader';
import { useDialog } from '@/context/DialogContext';
import { apiFetch } from '@/services/apiClient';

const tabs = { ambassador:'Campus Ambassador Applications', admin:'Admin Applications', audit:'Audit Log' };
const date = value => value ? new Date(value).toLocaleString() : '—';
const button = 'rounded-xl bg-teal-600 px-4 py-2 font-semibold text-sm text-white hover:bg-teal-700 disabled:opacity-50';
export default function RoleApplications() {
  const dialog = useDialog();
  const [role,setRole] = useState('admin');
  const [status,setStatus] = useState('pending');
  const [page,setPage] = useState(1);
  const [rows,setRows] = useState(null);
  const [revision,reload] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const audit = role === 'audit';
  useEffect(() => {
    let live = true;
    setRows(null);
    setError('');
    const path = audit ? '/admin/audit-logs?page=' + page :
      '/admin/role-applications?' + new URLSearchParams({role,status,page});
    apiFetch(path).then(data => { if (live) setRows(data); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  },[role,status,page,revision,audit]);

  async function decide(row,action) {
    const reason = action === 'reject'
      ? await dialog.prompt({
          title: 'Rejection Reason',
          message: `Provide a reason for rejecting ${row.requestedRole} access for ${row.userId.email}.`,
          placeholder: 'Reason for rejection (10 to 1000 characters)',
          minLength: 10,
          maxLength: 1000,
          tone: 'danger',
        })
      : undefined;
    if (reason === null) return;
    const confirmed = await dialog.confirm({
      title: `${action[0].toUpperCase()}${action.slice(1)} Role Application`,
      message: `${action[0].toUpperCase()}${action.slice(1)} ${row.requestedRole} access for ${row.userId.email}?`,
      confirmLabel: action[0].toUpperCase() + action.slice(1),
      tone: action === 'reject' ? 'danger' : 'brand',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await apiFetch('/admin/role-applications/' + row._id + '/' + action,'POST',{confirmed:true,reason});
      reload(n => n + 1);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="min-h-screen bg-[#F7F9F9] flex">
    <DashboardSidebar />
    <div className="flex-1 md:ml-[220px] min-w-0">
      <DashboardHeader />
      <main className="max-w-7xl mx-auto space-y-5 p-6 sm:p-8 text-sm text-gray-700">
        <h1 className="text-2xl font-bold text-gray-900">Role Applications</h1>
        <div className="flex flex-wrap gap-2">
          {Object.entries(tabs).map(([key,label]) => <button key={key} aria-pressed={role === key}
            onClick={() => { setRole(key); setPage(1); }}
            className={role === key ? button : 'rounded-xl px-4 py-2 bg-white border border-gray-200'}>{label}</button>)}
          {!audit && <select aria-label="Application status" className="p-2 bg-white rounded-xl capitalize"
            value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
            {['pending','approved','rejected','revoked'].map(value => <option key={value}>{value}</option>)}
          </select>}
        </div>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {!error && !rows && <p>Loading…</p>}
        {rows?.length === 0 && <p>No records found.</p>}
        {rows?.map(row => {
          const user = row.userId;
          return <article key={row._id} className="rounded-2xl border border-gray-100 bg-white shadow-sm p-6 space-y-2 break-words">
            {audit ? <>
              <strong>{row.action} · {row.targetRole}</strong> · {date(row.createdAt)}
              <p>{row.actorId?.email || 'System or removed account'} → {row.targetUserId?.email || '—'}</p>
              <p>{row.previousRoles.join(', ')} → {row.updatedRoles.join(', ')}</p>
              <p>{row.reason}</p>
            </> : <>
              <h2 className="text-base font-bold">{user?.name || 'Deleted account'} · {user?.email}</h2>
              <p className="font-semibold text-teal-700 capitalize">{row.requestedRole} · {row.status}</p>
              <p>{row.source} · {date(row.submittedAt || row.createdAt)}</p>
              <p className="whitespace-pre-wrap">{row.reason}</p>
              {user && <details>
                <summary className="cursor-pointer font-semibold text-teal-700">View Student Profile</summary>
                <p>{user.headline} · {user.location}</p>
                <p>{user.college} · {user.course} · {user.branch} · {user.graduationYear}</p>
                <p>{user.skills?.map(skill => skill.name).join(', ') || user.primarySkills?.join(', ')}</p>
                <p>Profile {row.completion}% complete · Email {user.emailVerified ? 'verified' : 'unverified'} · {user.accountStatus}</p>
                <p>Current roles · {user.roles?.join(', ')}</p>
              </details>}
              {row.reviewedAt && <p>Reviewed by {row.reviewedBy?.email || 'System or removed account'} · {date(row.reviewedAt)}</p>}
              {row.revokedAt && <p>Revoked by {row.revokedBy?.email} · {date(row.revokedAt)}</p>}
              <p>{row.rejectionReason || row.revocationReason}</p>
              {user && row.status === 'pending' && <div className="flex flex-wrap gap-3">
                <button className={button} disabled={busy} onClick={() => decide(row,'approve')}>Approve Application</button>
                <button className="font-semibold text-red-700" disabled={busy} onClick={() => decide(row,'reject')}>Reject Application</button>
              </div>}
            </>}
          </article>;
        })}
        <div className="flex items-center gap-4">
          <button disabled={page === 1} onClick={() => setPage(page-1)}>Previous</button>
          {page}
          <button disabled={rows?.length !== 50} onClick={() => setPage(page+1)}>Next</button>
        </div>
      </main>
    </div>
  </div>;
}
