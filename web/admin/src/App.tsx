import { BrowserRouter, HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import "@/lib/i18n";
import { REMOTE } from "@/lib/remote";
import { AuthProvider, useAuth } from "@/lib/auth";
import { SiteProvider } from "@/lib/site";
import { ClockProvider } from "@/lib/clock";
import { RequireAuth } from "@/components/RequireAuth";
import { SessionLostDialog } from "@/components/SessionLostDialog";
import { SiteGate } from "@/components/SiteGate";
import AppShell from "@/components/AppShell";
import AnnouncementsPage from "@/pages/AnnouncementsPage";
import EventsPage from "@/pages/EventsPage";
import SponsorsPage from "@/pages/SponsorsPage";
import HalakhaPage from "@/pages/HalakhaPage";
import AlertsPage from "@/pages/AlertsPage";
import AboutPage from "@/pages/box/AboutPage";
import PairPage from "@/pages/box/PairPage";
import BoxDashboardPage from "@/pages/box/BoxDashboardPage";
import PrayersPage from "@/pages/box/PrayersPage";
import EveningsPage from "@/pages/box/EveningsPage";
import HazkarotPage from "@/pages/box/HazkarotPage";
import ThemePage from "@/pages/box/ThemePage";
import LayoutPage from "@/pages/box/LayoutPage";
import BoxSitePage from "@/pages/box/BoxSitePage";
import BackupPage from "@/pages/box/BackupPage";
import CountdownsPage from "@/pages/box/CountdownsPage";
import DayTimesPage from "@/pages/box/DayTimesPage";
import DevicesPage from "@/pages/box/DevicesPage";
import InternetPage from "@/pages/box/InternetPage";

function Pages() {
  return (
    <Routes>
      <Route path="/admin/login" element={<PairPage />} />
      <Route
        element={
          <RequireAuth>
            <SiteProvider>
              <ClockProvider>
                <AppShell />
              </ClockProvider>
            </SiteProvider>
          </RequireAuth>
        }
      >
        <Route element={<SiteGate />}>
          <Route path="/admin" element={<BoxDashboardPage />} />
          <Route path="/admin/prayers" element={<PrayersPage key="prayers" />} />
          <Route path="/admin/classes" element={<PrayersPage key="classes" classes />} />
          <Route path="/admin/day-times" element={<DayTimesPage />} />
          <Route path="/admin/countdowns" element={<CountdownsPage />} />
          <Route path="/admin/evenings" element={<EveningsPage />} />
          <Route path="/admin/hazkarot" element={<HazkarotPage />} />
          <Route path="/admin/content/announcements" element={<AnnouncementsPage />} />
          <Route path="/admin/content/halakha" element={<HalakhaPage />} />
          <Route path="/admin/content/alerts" element={<AlertsPage />} />
          <Route path="/admin/content/events" element={<EventsPage />} />
          <Route path="/admin/content/sponsors" element={<SponsorsPage />} />
          <Route path="/admin/theme" element={<ThemePage />} />
          <Route path="/admin/layout" element={<LayoutPage />} />
          <Route path="/admin/site" element={<BoxSitePage />} />
          <Route path="/admin/backup" element={<BackupPage />} />
          <Route path="/admin/about" element={<AboutPage />} />
          <Route path="/admin/devices" element={<DevicesPage />} />
          {!REMOTE && <Route path="/admin/internet" element={<InternetPage />} />}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}

// Sur openluach.com, les pages n'existent pas une par une : l'adresse de la page reste après « # ».
const Router = REMOTE ? HashRouter : BrowserRouter;

function Entry() {
  const { t } = useTranslation();
  const { loading, unreachable } = useAuth();
  if (loading) {
    return (
      <div className="p-8" role="status" data-testid={unreachable ? "server-unreachable" : "app-loading"}>
        {unreachable ? t(REMOTE ? "remote.unreachable" : "app.unreachable") : t("app.loading")}
      </div>
    );
  }
  return (
    <>
      <Pages />
      <SessionLostDialog />
    </>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <Entry />
      </AuthProvider>
    </Router>
  );
}
