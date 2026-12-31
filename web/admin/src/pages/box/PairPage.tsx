import { Dedication } from "@/components/Dedication";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { PairForm } from "@/components/PairForm";

export default function PairPage() {
  const { t } = useTranslation();
  const { authenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (authenticated) {
      navigate((location.state as { from?: { pathname: string } } | null)?.from?.pathname || "/admin", { replace: true });
    }
  }, [authenticated, location.state, navigate]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted/30 p-4">
      <Card title={t("pair.title")} className="w-full max-w-sm"><PairForm /></Card>
      <Dedication />
    </div>
  );
}
