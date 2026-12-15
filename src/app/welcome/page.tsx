import { getWorkspaceSession } from '@/lib/data/session';
import { WelcomePortal } from '@/components/welcome/welcome-portal';

export const dynamic = 'force-dynamic';

export default async function WelcomePage() {
  const session = await getWorkspaceSession();

  return (
    <WelcomePortal
      staffList={session.staffList}
      initialStaffId={session.activeStaff.id}
      storageMode={session.supabaseConfigured ? 'cloud' : 'local'}
    />
  );
}
