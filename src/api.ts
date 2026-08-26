import { useEffect, useRef, useState } from "react";
import type { RoomState } from "./types";

function apiUrl() {
  return "/api";
}

export function friendlyError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err || "");
  if (
    /failed to fetch|networkerror|load failed|network request failed|internet connection|offline|aborted|cancelled|timeout/i.test(
      msg
    )
  ) {
    return "تعذر الاتصال. تحقق من الشبكة ثم أعد المحاولة.";
  }
  return msg || "تعذر الاتصال";
}

async function api<T>(action: string, body: object = {}): Promise<T> {
  try {
    const res = await fetch(apiUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
    const text = await res.text();
    let data: { error?: string } = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error("تعذر الاتصال بالخادم");
    }
    if (!res.ok || data.error) throw new Error(data.error || "تعذر تنفيذ الطلب");
    return data as T;
  } catch (err) {
    throw new Error(friendlyError(err));
  }
}

export function useRoom(code: string | null) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState("");
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (!code) return;
    let stop = false;
    let timer = 0;

    const load = async () => {
      try {
        if (stop) return;
        const data = await api<{ state: RoomState }>("state", { code });
        if (stop) return;
        setState(data.state);
        setError("");
        if (data.state.status === "finished") {
          stop = true;
          window.clearInterval(timer);
        }
      } catch (err) {
        if (stop) return;
        if (stateRef.current?.status === "finished") {
          setError("");
          return;
        }
        if (stateRef.current) return;
        setError(friendlyError(err));
      }
    };

    load();
    timer = window.setInterval(load, 1500);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [code]);

  async function act(action: string, extra: object = {}) {
    const data = await api<{ state?: RoomState }>(action, { code, ...extra });
    if (data.state) {
      setState(data.state);
      setError("");
    }
    return data;
  }

  useEffect(() => {
    if (!error) return;
    const hide = window.setTimeout(() => setError(""), 4000);
    return () => window.clearTimeout(hide);
  }, [error]);

  return { state, error, setError, act };
}

export async function createRoom() {
  return api<{ code: string; hostToken: string }>("create");
}

export async function joinRoom(code: string, name: string) {
  return api<{ playerToken: string; playerId: number; name: string; code: string }>("join", {
    code,
    name,
  });
}
