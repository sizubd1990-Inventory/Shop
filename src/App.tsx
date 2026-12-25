import { useEffect, useState } from 'react';
import { AdminShell } from './components/AdminShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlassBackdrop } from './components/GlassBackdrop';
import { LandingPage } from './components/LandingPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SUPER_ADMIN_EMAIL } from './types/inventory';

function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#/admin' ||
    window.location.hash.startsWith('#/admin/') ||
    window.location.pathname === '/admin' ||
    window.location.pathname.startsWith('/admin/')
  );
}

function AppGate() {
  const { user, authReady, authError, signInWithGoogle } = useAuth();
  const [adminMode, setAdminMode] = useState<boolean>(() => isAdminLocation());

  useEffect(() => {
    const sync = () => setAdminMode(isAdminLocation());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  const isSuperAdmin =
    Boolean(user?.emailVerified) &&
    (user?.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();

  const enterAdmin = () => {
    window.location.hash = '#/admin';
    setAdminMode(true);
  };

  const exitAdmin = () => {
    if (window.location.pathname.startsWith('/admin')) {
      window.history.replaceState(null, '', '/');
    }
    window.location.hash = '';
    setAdminMode(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-6">
        <GlassBackdrop />
        <div className="glass-panel glass-enter rounded-2xl px-8 py-6 flex items-center gap-3">
          <span className="w-4 h-4 rounded-full border-2 border-[#0F5132]/30 border-t-[#0F5132] animate-spin" />
          <p className="text-sm font-medium text-[#0F172A]">Loading StockLedger...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LandingPage onSignIn={signInWithGoogle} authError={authError} />;
  }

  if (isSuperAdmin && adminMode) {
    return <AdminShell onExitAdmin={exitAdmin} />;
  }

  return <WorkspaceShell onOpenAdminPortal={isSuperAdmin ? enterAdmin : undefined} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </ErrorBoundary>
  );
}
