import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, onSessionLost, sessionOpened } from "./api";
import { ApiError, apiError } from "./errors";

interface AuthState {
  authenticated: boolean;
  loading: boolean;
  /** Le serveur ne répond pas ; on réessaie tout seul. */
  unreachable: boolean;
  /** Le serveur ne nous reconnaît plus. La page reste ouverte dessous, avec sa saisie. */
  sessionLost: boolean;
}

interface AuthContextValue extends AuthState {
  refresh: () => Promise<void>;
  pair: (code: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  /** Quitte la page après une session perdue, sans se reconnecter. */
  leave: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const RETRY_MS = 3000;
const SIGNED_OUT = { authenticated: false, loading: false, unreachable: false, sessionLost: false };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    authenticated: false,
   
    loading: true,
    unreachable: false,
    sessionLost: false,
  });

  const refresh = useCallback(async () => {
    const { data, error, response } = await api.GET("/api/admin/me");
    // Seul un 401 veut dire « pas appairé » ; dans le doute (panne, réponse coupée), on réessaiera.
    if (response.status !== 401 && (error || !data)) throw apiError(error, response);
    setState({ ...SIGNED_OUT, authenticated: data?.authenticated ?? false });
  }, []);

  const pair = async (code: string) => {
    try {
      const { data, error, response } = await api.POST("/api/admin/pair", { body: { code } });
      if (error || !data) return { ok: false, error: apiError(error, response).message };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.message : new ApiError("unknown", 0).message };
    }
    setState((s) => ({ ...s, ...SIGNED_OUT, authenticated: true }));
    sessionOpened();
    return { ok: true };
  };

  const leave = () => setState((s) => ({ ...s, ...SIGNED_OUT }));

  const logout = async () => {
    const { error, response } = await api.POST("/api/admin/logout");
    // 401 : la session n'existait déjà plus.
    if (response.status >= 400 && response.status !== 401) throw apiError(error, response);
    leave();
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const start = () => {
      refresh().catch(() => {
        if (stopped) return;
        setState((s) => ({ ...s, unreachable: true }));
        timer = setTimeout(start, RETRY_MS);
      });
    };
    start();
    const unsubscribe = onSessionLost(() => setState((s) => (s.authenticated ? { ...s, sessionLost: true } : s)));
    return () => { stopped = true; clearTimeout(timer); unsubscribe(); };
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ ...state, refresh, pair, logout, leave }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
