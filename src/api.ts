import { useEffect, useState } from "react";
import type { RoomState } from "./types";

function apiUrl() {
  return "/api";
}

async function api<T>(action: string, body: object = {}): Promise<T> {
  const res = await fetch(apiUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...body }),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || "تعذر تنفيذ الطلب");
  return data as T;
}

export function useRoom(code: string | null) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    if (!code) return;
    const data = await api<{ state: RoomState }>("state", { code });
    setState(data.state);
  }

  useEffect(() => {
    if (!code) return;
    let stop = false;
    const load = async () => {
      try {
        if (!stop) await refresh();
      } catch (err) {
        if (!stop) setError(err instanceof Error ? err.message : "تعذر الاتصال");
      }
    };
    load();
    const timer = setInterval(load, 1500);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [code]);

  async function act(action: string, extra: object = {}) {
    const data = await api<{ state?: RoomState }>(action, { code, ...extra });
    if (data.state) setState(data.state);
    return data;
  }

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
