import DashboardSidebar from '@/components/DashboardSidebar';
import DashboardHeader from '@/components/DashboardHeader';
import { MyRoles } from '@/features/auth/PortalAccess';

export default function Roles() {
  return <div className="min-h-screen bg-[#F7F9F9]">
    <DashboardSidebar />
    <div className="md:ml-[220px]"><DashboardHeader /><main className="p-6 max-w-4xl mx-auto"><MyRoles /></main></div>
  </div>;
}
