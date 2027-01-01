import { useEffect, useState } from "react";
import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Menu, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo.svg";
import { ClockWarning } from "@/components/ClockWarning";
import { Dedication } from "@/components/Dedication";
import { useSite } from "@/lib/site";
import { REMOTE } from "@/lib/remote";
import { ShabbatBanner } from "@/components/ShabbatBanner";

interface NavItem { to: string; labelKey: string; end?: boolean }

const nav: NavItem[] = [
  { to: "/admin", labelKey: "nav.dashboard", end: true },
  { to: "/admin/prayers", labelKey: "nav.prayers" },
  { to: "/admin/classes", labelKey: "nav.classes" },
  { to: "/admin/day-times", labelKey: "nav.day_times" },
  { to: "/admin/countdowns", labelKey: "nav.countdowns" },
  { to: "/admin/evenings", labelKey: "nav.evenings" },
  { to: "/admin/hazkarot", labelKey: "nav.hazkarot" },
  { to: "/admin/content/announcements", labelKey: "nav.announcements" },
  { to: "/admin/content/halakha", labelKey: "nav.halakha" },
  { to: "/admin/content/alerts", labelKey: "nav.alerts" },
  { to: "/admin/content/events", labelKey: "nav.events" },
  { to: "/admin/content/sponsors", labelKey: "nav.sponsors" },
  { to: "/admin/theme", labelKey: "nav.theme" },
  { to: "/admin/layout", labelKey: "nav.layout" },
  { to: "/admin/site", labelKey: "nav.settings" },
  { to: "/admin/backup", labelKey: "nav.backup" },
  { to: "/admin/devices", labelKey: "nav.devices" },
  // De loin, on y est déjà.
  ...(REMOTE ? [] : [{ to: "/admin/internet", labelKey: "nav.internet" }]),
  { to: "/admin/about", labelKey: "nav.about" },
];

export default function AppShell() {
  const { t, i18n } = useTranslation();
  const { logout } = useAuth();
  const { site } = useSite();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="min-h-screen md:flex">
      <header className="md:hidden sticky top-0 z-40 flex items-center justify-between border-b bg-background px-4 py-2">
        <span className="flex items-center gap-2 font-semibold"><img src={logo} alt="" className="h-6 w-6" />{t("app.title")}</span>
        <Button variant="ghost" size="icon" aria-label={t("app.menu")} aria-expanded={open} aria-controls="main-menu"
          onClick={() => setOpen((v) => !v)} data-testid="menu-btn">
          {open ? <X /> : <Menu />}
        </Button>
      </header>
      <aside id="main-menu" className={cn("bg-muted/40 border-b md:border-b-0 md:border-e p-4 flex-col md:flex md:w-60 md:shrink-0 md:h-screen md:sticky md:top-0 md:overflow-y-auto", open ? "flex" : "hidden")}>
        <div className="hidden md:flex items-center gap-2 text-xl font-semibold mb-6" data-testid="app-title">
          <img src={logo} alt="" className="h-8 w-8" />
          {t("app.title")}
        </div>
        <nav className="flex flex-col gap-1" data-testid="nav">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  "px-3 py-2.5 md:py-2 rounded-md text-base md:text-sm transition-colors",
                  isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                )
              }
            >
              {t(n.labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-4 md:mt-auto md:pt-4 space-y-2">
          <select
            value={i18n.resolvedLanguage}
            onChange={(e) => i18n.changeLanguage(e.target.value)}
            aria-label={t("app.language")}
            className="w-full h-10 rounded-md border border-input bg-background px-2 text-base md:text-sm"
            data-testid="lang-picker"
          >
            <option value="fr">Français</option>
            <option value="he">עברית</option>
            <option value="en">English</option>
          </select>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            data-testid="logout-btn"
            onClick={async () => {
              setError(null);
              try {
                await logout();
                navigate("/admin/login", { replace: true });
              } catch (e) {
                setError(messageOf(e));
              }
            }}
          >
            {t("auth.logout")}
          </Button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 md:min-h-screen flex flex-col">
        {site?.shabbat_mode === "static_frozen" && <ShabbatBanner />}
        <ClockWarning />
        <div className="flex-1"><Outlet /></div>
        <Dedication />
      </main>
    </div>
  );
}
