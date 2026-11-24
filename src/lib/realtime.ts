import "server-only";
import postgres from "postgres";
import { env } from "./env";
import { logEvent } from "./logger";

type Listener = () => void;
type Hub = { subs: Map<string, Set<Listener>>; started?: Promise<void> };

// Surec basina tek LISTEN baglantisi; kiraci bazinda abonelere dagitilir.
const g = globalThis as unknown as { __rtHub?: Hub };
const hub: Hub = (g.__rtHub ??= { subs: new Map() });

function start() {
  hub.started ??= (async () => {
    const listener = postgres(env().DATABASE_URL, { max: 1 });
    await listener.listen("appointments", (tenantId) => {
      hub.subs.get(tenantId)?.forEach((fn) => fn());
    });
  })().catch((err) => {
    hub.started = undefined;
    void logEvent({ code: "realtime.listen", source: "canli-takvim", error: err });
  });
  return hub.started;
}

export async function subscribe(tenantId: string, fn: Listener): Promise<() => void> {
  await start();
  let set = hub.subs.get(tenantId);
  if (!set) hub.subs.set(tenantId, (set = new Set()));
  set.add(fn);
  return () => {
    set!.delete(fn);
    if (set!.size === 0) hub.subs.delete(tenantId);
  };
}
