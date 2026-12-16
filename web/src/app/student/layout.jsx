import PortalGuard from '@/components/PortalGuard';

export default function Layout({ children }) {
  return <PortalGuard role="student">{children}</PortalGuard>;
}
