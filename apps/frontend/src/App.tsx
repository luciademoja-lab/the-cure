import { useEffect } from 'react';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { TrailWatcher } from './components/TrailWatcher';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LevelGate } from './components/auth/LevelGate';
import { Navbar } from './components/organisms/Navbar';
import { OrbitNav } from './components/organisms/OrbitNav';
import { LandingPage } from './pages/LandingPage';
import { JournalPage } from './pages/JournalPage';
import { DiaryPage } from './pages/DiaryPage';
import { TheForge } from './pages/TheForgePage';
import { Contatti } from './pages/Contatti';
import { GamingPage } from './pages/GamingPage';
import { SynchronicitiesPage } from './pages/SynchronicitiesPage';
import { TarotPage } from './pages/TarotPage';
import { CollectivePage } from './pages/CollectivePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { PlansPage } from './pages/PlansPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { LorePage } from './pages/LorePage';
import { FaqPage } from './pages/FaqPage';
import { PrivacyPage } from './pages/legal/PrivacyPage';
import { TermsPage } from './pages/legal/TermsPage';
import { CookiePage } from './pages/legal/CookiePage';
import { DisclaimerPage } from './pages/legal/DisclaimerPage';
import { Footer } from './components/organisms/Footer';
import { FairyLayer } from './components/fairy/FairyLayer';

/** Ogni pagina nuova si apre dall'inizio, non dal punto in cui era scorsa la precedente. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <TrailWatcher />
        <Navbar />
        <OrbitNav />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/diario" element={
            <ProtectedRoute>
              <DiaryPage />
            </ProtectedRoute>
          } />
          <Route path="/journal" element={
            <ProtectedRoute>
              <JournalPage />
            </ProtectedRoute>
          } />
          {/* La Daily Light si fa in chat con Elayra: il vecchio indirizzo la avvia lì. */}
          <Route path="/daily-light" element={<Navigate to="/journal?light=1" replace />} />
          <Route path="/forge" element={
            <ProtectedRoute>
              <LevelGate page="forge">
                <TheForge />
              </LevelGate>
            </ProtectedRoute>
          } />
          <Route path="/tarot" element={
            <ProtectedRoute>
              <LevelGate page="tarot">
                <TarotPage />
              </LevelGate>
            </ProtectedRoute>
          } />
          <Route path="/synchronicities" element={
            <ProtectedRoute>
              <LevelGate page="synchronicities">
                <SynchronicitiesPage />
              </LevelGate>
            </ProtectedRoute>
          } />
          <Route path="/collective" element={
            <ProtectedRoute>
              <LevelGate page="collective">
                <CollectivePage />
              </LevelGate>
            </ProtectedRoute>
          } />
          <Route path="/plans" element={
            <ProtectedRoute>
              <PlansPage />
            </ProtectedRoute>
          } />
          <Route path="/profile" element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          } />
          <Route path="/admin" element={
            <ProtectedRoute>
              <AdminPage />
            </ProtectedRoute>
          } />
          <Route path="/faq" element={<FaqPage />} />
          {/* Lore: tre capitoli del libro aperti a tutti, anche senza account. */}
          <Route path="/lore" element={<LorePage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/termini" element={<TermsPage />} />
          <Route path="/cookie" element={<CookiePage />} />
          <Route path="/disclaimer" element={<DisclaimerPage />} />
          <Route path="/contatti" element={<Contatti />} />
          <Route path="/gaming" element={
            <ProtectedRoute>
              <GamingPage />
            </ProtectedRoute>
          } />
        </Routes>
        <FairyLayer />
        <Footer />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
