import { ErrorBoundary } from './components/ErrorBoundary';
import { GlassBackdrop } from './components/GlassBackdrop';
import { LandingPage } from './components/LandingPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import { Toaster } from './components/ui/sonner';
import { AuthProvider, useAuth } from './context/AuthContext';

function AppGate() {
  const { user, authReady, authError, signInWithGoogle } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-6">
        <GlassBackdrop />
        <div className="rounded-lg border border-white/80 bg-white/70 backdrop-blur-xl px-6 py-4 shadow-sm flex items-center gap-3">
          <span className="w-4 h-4 rounded-full border-2 border-muted border-t-primary animate-spin" />
          <p className="text-sm font-medium text-foreground">Loading StockLedger...</p>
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
        <Toaster />
      </AuthProvider>
    </ErrorBoundary>
  );
}
