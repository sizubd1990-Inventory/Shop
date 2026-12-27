import { ErrorBoundary } from './components/ErrorBoundary';
import { GlassBackdrop } from './components/GlassBackdrop';
import { LandingPage } from './components/LandingPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import { AuthProvider, useAuth } from './context/AuthContext';

function AppGate() {
  const { user, authReady, authError, signInWithGoogle } = useAuth();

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

  return <WorkspaceShell />;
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
