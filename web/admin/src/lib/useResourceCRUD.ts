// Generic CRUD hook for admin resources. The type parameters are:
//   - T: the API entity (with `id` field)
//   - I: the input shape used for create/update
//
// Each consumer instantiates it with a small adapter that maps to the
// concrete `api.GET/POST/PATCH/DELETE` calls (because openapi-fetch is
// path-string typed and cannot be made fully generic).
import { useCallback, useRef, useState } from "react";
import { messageOf } from "@/lib/errors";
import { useReload } from "@/lib/useReload";

export interface CRUDAdapter<T, I> {
  list: () => Promise<T[]>;
  create: (input: I) => Promise<T>;
  update: (id: number, input: I) => Promise<T>;
  remove: (id: number) => Promise<void>;
}

export interface CRUDState<T> {
  items: T[];
  loading: boolean;
  error: string | null;
}

export function useResourceCRUD<T extends { id: number }, I>(adapter: CRUDAdapter<T, I>) {
  const [state, setState] = useState<CRUDState<T>>({ items: [], loading: true, error: null });

  // Hold the adapter in a ref. Callers typically pass an inline object literal
  // (e.g. useEvents() → useResourceCRUD({list, create, …})), which would be a
  // fresh identity on every render — that previously made refresh/create/…
  // unstable and re-fired the mount effect on every render, producing an
  // infinite fetch loop the moment the page first renders.
  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;

  // Une réponse lente ne doit pas remplacer celle d'une lecture demandée après elle.
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const items = await adapterRef.current.list();
      if (mine === latest.current) setState({ items, loading: false, error: null });
    } catch (e) {
      if (mine === latest.current) setState((s) => ({ ...s, loading: false, error: messageOf(e) }));
    }
  }, []);

  const create = useCallback(async (input: I) => {
    await adapterRef.current.create(input);
    await refresh();
  }, [refresh]);

  const update = useCallback(async (id: number, input: I) => {
    await adapterRef.current.update(id, input);
    await refresh();
  }, [refresh]);

  const remove = useCallback(async (id: number) => {
    await adapterRef.current.remove(id);
    await refresh();
  }, [refresh]);

  useReload(refresh);

  return { ...state, refresh, create, update, remove };
}
