"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConversationEvent, ProjectId } from "@/domain/types";
import { useServices } from "@/services/provider";
import type { Unsubscribe } from "@/services/contracts";

export interface LiveResult<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/**
 * Loads data through a service call and reloads it whenever `subscribe`
 * reports a change. Previous data is kept while reloading (no flicker).
 */
export function useLive<T>(
  load: () => Promise<T>,
  deps: unknown[],
  subscribe?: (onChange: () => void) => Unsubscribe,
): LiveResult<T> {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });
  const seq = useRef(0);
  const pending = useRef(false);

  const run = useCallback(() => {
    const id = ++seq.current;
    loadRef
      .current()
      .then((data) => {
        if (id === seq.current) setState({ data, loading: false });
      })
      .catch((error: unknown) => {
        if (id === seq.current) setState((s) => ({ data: s.data, error, loading: false }));
      });
  }, []);

  const schedule = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    queueMicrotask(() => {
      pending.current = false;
      run();
    });
  }, [run]);

  useEffect(() => {
    run();
    const unsub = subscribe?.(schedule);
    const counter = seq;
    return () => {
      counter.current++;
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data: state.data, error: state.error, loading: state.loading && state.data === undefined, reload: run };
}

type EventType = ConversationEvent["type"];

/** useLive scoped to a project's event stream, optionally filtered by event type. */
export function useProjectLive<T>(
  projectId: ProjectId,
  load: () => Promise<T>,
  deps: unknown[],
  types?: EventType[],
): LiveResult<T> {
  const services = useServices();
  return useLive(load, [projectId, ...deps], (onChange) =>
    services.conversation.subscribe(projectId, (e) => {
      if (!types || types.includes(e.type) || (e.type === "project.updated" && types.includes("project.updated"))) onChange();
    }),
  );
}
