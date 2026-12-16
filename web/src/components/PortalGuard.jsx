'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { apiFetch } from '@/services/apiClient';

export default function PortalGuard({ role, children }) {
  const router = useRouter();
  const path = usePathname();
  const [verified,setVerified] = useState(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      try {
        const user = await apiFetch('/auth/me');
        if (!live) return;
        if (user.activeRole === role) return setVerified(path);
      } catch { if (!live) return; }
      setVerified(null);
      router.replace('/login?role=' + role);
    };
    check();
    window.addEventListener('focus',check);
    window.addEventListener('storage',check);
    return () => {
      live = false;
      window.removeEventListener('focus',check);
      window.removeEventListener('storage',check);
    };
  },[path,role,router]);
  return verified === path ? children : null;
}
