"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { warmMotion } from "@/features/guest-theme/motion/motion";
import motionStyles from "@/features/guest-theme/motion/motion.module.css";
import { useReveal } from "@/features/guest-theme/motion/reveal";
import { sparkFrom } from "@/features/guest-theme/motion/spark";
import { waitState, type WaitRange } from "@/features/menu/guest-menu/hints";
import { localized } from "@/features/menu/guest-menu/view-model";
import { OrderEmpty } from "./order-empty";
import {
  CheckIcon,
  MinusIcon,
  Notice,
  ORDER_BAR,
  ORDER_COLUMN,
  PlusIcon,
  SECTION_TITLE,
  STEP,
  Txt,
} from "@/features/menu/guest-menu/ui";
import { DishOrbit, type OrbitDish } from "./dish-orbit";
import { fetchSuggestions } from "@/features/menu/guest-menu/suggestions-logic";
import type { Locale } from "@/i18n/routing";
import { formatTime } from "@/lib/format/date";
import { formatAmd } from "@/lib/format/money";
import { useGuestChannel } from "@/lib/realtime/use-guest-channel";
import { getBrowserClient } from "@/lib/supabase/browser";
import type { Database } from "@/lib/supabase/database";
import { OPEN_CART_KEY, addToCart, cartKey } from "./cart-store";
import { substituteOf } from "./substitutions-parse";
import { MAX_PEOPLE, repeatLines, shareOf } from "./repeat";
import { useGuestI18n } from "./guest-i18n-context";
import { loadGuestSession, saveGuestSession } from "./guest-session";
import { classifyOrderError } from "./order-errors";
import { beginRequest, clearRequest, loadRequest, RETRY_MS, type PendingRequest } from "./pending-request";
import { NotifyReady } from "./notify-ready";
import {
  answeredSince,
  nextExpiry,
  serviceLines,
  type ServiceKind,
  type ServiceRequest,
} from "./service-status";
import type { Dishes } from "./cant-make";
import { GamesCorner } from "@/features/games/games-corner";
import { DOCK_SPACE, DOCK_SPACE_TALL, GuestDock, type DockItem } from "@/features/menu/guest-menu/guest-dock";
import {
  BellRing,
  Check,
  CheckCheck,
  ChefHat,
  ChevronRight,
  ClipboardCheck,
  ConciergeBell,
  Gamepad2,
  ReceiptText,
  RotateCcw,
  Send,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { AnimatedCircularProgressBar } from "@/components/magicui/animated-circular-progress-bar";
import { ShimmerButton } from "@/components/magicui/shimmer-button";
import { useCallWaiter } from "@/features/menu/guest-menu/call-waiter-state";
import { displayStatus, isActive, type DisplayStatus, type OrderState } from "./order-status";

// Only fetched when the kitchen could not make a dish (ADR-081).
const CantMakeNote = dynamic(() => import("./cant-make").then((m) => m.CantMakeNote), { ssr: false });
// The menu's waiter choices, for a table with no order from this phone yet.
const CallWaiterPrompt = dynamic(
  () => import("@/features/menu/guest-menu/call-waiter-button").then((m) => m.CallWaiterPrompt),
  { ssr: false },
);

type Db = SupabaseClient<Database>;
type Names = Record<string, string | null> | null;
type Line = {
  id: string;
  item_id: string | null;
  name_i18n: Names;
  quantity: number;
  cancelled_quantity: number;
  line_total: number;
  note: string | null;
  sort: number;
  order_item_modifiers: { name_i18n: Names; modifier_id: string | null }[];
  /** ADR-076: {from, to, price_delta} when an ingredient was replaced; absent before that migration. */
  substitution?: unknown;
  /** ADR-081: when the kitchen could not make it; absent before that migration. */
  cant_make_at?: string | null;
};
type Order = OrderState & {
  id: string;
  location_id: string;
  number: number;
  total: number;
  placed_at: string;
  reject_reason: string | null;
  order_items: Line[];
};
type Request = ServiceRequest;
type Data = { orders: Order[]; requests: Request[]; closed: boolean };

// The stages before "ready": the only time «Notify me when it's ready» makes sense.
const waiting = new Set<DisplayStatus>(["received", "accepted", "cooking"]);

const ORDER_COLUMNS =
  "id, location_id, number, status, kitchen_status, paid_at, total, placed_at, reject_reason, possible_duplicate_of, " +
  "order_items(*, order_item_modifiers(name_i18n, modifier_id))";

// The guest session of this phone at this table: remembered from ordering,
// or (another tab, cleared storage) the newest one RLS lets this user read.
async function findGuestSession(db: Db, tableId: string): Promise<string | null> {
  const { data } = await db.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  const remembered = loadGuestSession(window.localStorage, tableId, userId);
  if (remembered) return remembered;
  const { data: rows } = await db
    .from("guest_sessions")
    .select("id")
    .eq("table_id", tableId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1);
  const id = rows?.[0]?.id ?? null;
  if (id) saveGuestSession(window.localStorage, tableId, userId, id);
  return id;
}

// The table's open requests and the ones answered a moment ago («Գնում եմ»),
// also those another phone at the table started (ADR-090). Before that
// migration is applied: this guest's own rows, as before.
async function loadRequests(db: Db, guestSessionId: string) {
  const viaTable = await db.schema("api").rpc("guest_service_status", { p_guest_session_id: guestSessionId });
  if (viaTable.error?.code !== "PGRST202") return viaTable;
  return db
    .from("service_requests")
    .select("id, kind, status, resolved_at")
    .eq("guest_session_id", guestSessionId)
    .or(`status.neq.resolved,resolved_at.gte.${answeredSince(Date.now())}`);
}

async function load(db: Db, guestSessionId: string): Promise<Data | null> {
  const [orders, requests, session] = await Promise.all([
    db
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("guest_session_id", guestSessionId)
      .order("placed_at", { ascending: false }),
    loadRequests(db, guestSessionId),
    db.from("guest_sessions").select("revoked_at, expires_at").eq("id", guestSessionId).maybeSingle(),
  ]);
  if (orders.error || requests.error || session.error) return null;
  const s = session.data;
  return {
    orders: orders.data as unknown as Order[],
    requests: requests.data as Request[],
    closed: !s || s.revoked_at !== null || new Date(s.expires_at) <= new Date(),
  };
}

// "Usually ready in 10–15 min" from the café's own rounds (ADR-060), and,
// well past that, a calm "taking longer than usual" with the waiter as the
// way out. Re-checked every 30 seconds; never a countdown.
function WaitLine({ wait, placedAt }: { wait: WaitRange; placedAt: string }) {
  const { t } = useGuestI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const late = waitState(wait, placedAt, now) === "late";
  return (
    <p className="text-muted text-body" data-testid="order-wait" data-late={late}>
      {late ? t("wait.late") : t(wait.low === wait.high ? "wait.usualOne" : "wait.usual", wait)}
    </p>
  );
}

// Pieces of the order page that rise into view as the guest scrolls to them
// (the games at the bottom): the same entrance the menu's cards use.
function Rise({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useReveal(ref);
  return (
    <div ref={ref} className={motionStyles.reveal}>
      {children}
    </div>
  );
}

// «Recommended for you» under the order, most fitting first (owner, 7 Dec: the
// most accurate way, not AI): for each dish this table ordered, the same
// suggestions the menu gives after «Add» (api.public_suggestions: the café's
// own pairs, its type rules such as main → side or drink, and what its guests
// really order together, ADR-077), then the learned pairs (ADR-060), then the
// menu's best-looking dishes, turning on an orbit so the page is never empty.
const MAX_ASKED = 4;

function RecommendedCard({
  dishes,
  menuHref,
  ordered,
  pairs,
  locationId,
  onAdd,
}: {
  dishes: OrbitDish[];
  menuHref: string;
  ordered: string[];
  pairs: Record<string, string[]>;
  locationId: string | null;
  onAdd?: (itemId: string) => void;
}) {
  const { t } = useGuestI18n();
  const [fitting, setFitting] = useState<string[]>([]);
  const askedFor = [...new Set(ordered)].slice(-MAX_ASKED).join(",");
  useEffect(() => {
    if (!locationId || !askedFor) return;
    const ids = askedFor.split(",");
    const stop = new AbortController();
    void Promise.all(ids.map((id) => fetchSuggestions(locationId, id, ids, stop.signal))).then((lists) => {
      if (stop.signal.aborted) return;
      // Round-robin, so every ordered dish gets its best match near the front.
      const out: string[] = [];
      for (let k = 0; k < 3; k++) for (const list of lists) if (list?.[k]) out.push(list[k]!.itemId);
      setFitting(out);
    });
    return () => stop.abort();
  }, [locationId, askedFor]);
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const skip = new Set(ordered);
  const first = [...fitting, ...ordered.flatMap((id) => pairs[id] ?? [])].flatMap((id) =>
    byId.get(id) ? [byId.get(id)!] : [],
  );
  const all = [
    ...new Map([...first, ...dishes].filter((d) => !skip.has(d.id)).map((d) => [d.id, d])).values(),
  ];
  // Plates with a photo only, when there are enough of them; an orbit of empty plates says nothing.
  const photos = all.filter((d) => d.image);
  const list = (photos.length >= 4 ? photos : all).slice(0, 9);
  if (list.length < 3) return null;
  return (
    // Part of the page, not a card on it: the page colour, the menu's heading style.
    <section aria-labelledby="rec-title">
      <DishOrbit
        dishes={list}
        menuHref={menuHref}
        onAdd={onAdd}
        heading={
          <div className="min-w-0">
            <h2 id="rec-title" className={SECTION_TITLE}>
              {t("order.recommended")}
            </h2>
            {/* Why these dishes: the café's own pairings with what is ordered. */}
            <p className="text-muted text-label mt-0.5 flex items-center gap-1.5">
              <Sparkles size={15} aria-hidden className="text-accent-text flex-none" />
              {t("order.recommendedWhy")}
            </p>
          </div>
        }
      />
    </section>
  );
}

// The order's state at a glance (owner, 6 Dec 2026): Magic UI's animated ring
// fills step by step (sent, accepted, cooking, ready, served) round the step's
// icon, and breathes while the kitchen works; the headline beside it names the
// state. It replaced the four bars and their sentence.
const RING: Record<DisplayStatus, { value: number; Icon: typeof Send }> = {
  received: { value: 15, Icon: Send },
  accepted: { value: 35, Icon: ClipboardCheck },
  cooking: { value: 60, Icon: ChefHat },
  ready: { value: 85, Icon: BellRing },
  served: { value: 100, Icon: CheckCheck },
  paid: { value: 100, Icon: CheckCheck },
  rejected: { value: 0, Icon: Send },
  cancelled: { value: 0, Icon: Send },
};

function StatusRing({ status, mark }: { status: DisplayStatus; mark?: Ref<HTMLSpanElement> }) {
  const { value, Icon } = RING[status];
  const done = status === "ready" || status === "served" || status === "paid";
  const working = waiting.has(status);
  return (
    <span
      ref={status === "ready" ? mark : undefined}
      data-testid={status === "ready" ? "ready-banner" : "tracker"}
      className={`relative grid flex-none place-items-center rounded-full ${working ? "motion-safe:animate-status-pulse" : ""} ${status === "ready" ? motionStyles.banner : ""}`}
      style={{ "--pulse": "color-mix(in srgb, var(--guest-accent) 22%, transparent)" } as CSSProperties}
      aria-hidden="true"
    >
      <AnimatedCircularProgressBar
        value={value}
        gaugePrimaryColor={done ? "var(--color-success)" : "var(--guest-accent)"}
        gaugeSecondaryColor="var(--guest-chip)"
        className="size-[68px] md:size-20"
      >
        <span className={done ? "text-success" : "text-ink"}>
          <Icon size={24} strokeWidth={2.2} />
        </span>
      </AnimatedCircularProgressBar>
    </span>
  );
}

function OrderCard({
  order,
  latest,
  part = "all",
  wait = null,
  details,
  onRepeat,
  cantMake,
  readyMark,
}: {
  order: Order;
  latest: boolean;
  /** The ready check before the headline: it slides in, and the spark bursts from it. */
  readyMark?: Ref<HTMLSpanElement>;
  /** The newest order is shown in two places: its status on the right, its lines on the left. */
  part?: "all" | "lines" | "status";
  details?: Record<string, string>;
  /** Alternatives for a dish the kitchen could not make (ADR-081). */
  cantMake?: { db: Db | null; dishes: Dishes | undefined; onAdd?: (order: Order, itemId: string) => void };
  wait?: WaitRange | null;
  /** "Order the same again": back to the menu with these dishes in the cart. */
  onRepeat?: (order: Order) => void;
}) {
  const { t, locale } = useGuestI18n();
  const status = displayStatus(order);
  const lines = [...order.order_items].sort((a, b) => a.sort - b.sort);
  const Title = latest ? "h2" : "h3";
  const voided = status === "rejected" || status === "cancelled";
  // An earlier order of one dish: its line already says the amount, so no
  // «Total» under it repeats it (the page's «All orders» sums the rounds).
  const active = lines.filter((l) => l.quantity > l.cancelled_quantity);
  const oneLine = !latest && !voided && active.length === 1 && active[0]!.line_total === order.total;
  const statusBlock =
    status === "rejected" ? (
      <div className="my-4 grid gap-1">
        <Notice tone="alert">
          {t("order.rejected")}
          {order.reject_reason ? ` ${t("order.reason", { reason: order.reject_reason })}` : null}
        </Notice>
      </div>
    ) : status === "cancelled" ? (
      <div className="my-4">
        <Notice tone="alert">{t("order.cancelled")}</Notice>
      </div>
    ) : latest ? (
      <>
        {/* Only the notes the guest must act on or wait for: a possible
            repeat waits for the waiter, an order not yet taken waits too. */}
        {status === "received" && (order.possible_duplicate_of || order.status === "placed") && (
          <p className="text-body leading-[1.45]">
            {order.possible_duplicate_of ? t("order.notes.duplicate") : t("order.notes.waiting")}
          </p>
        )}
        {wait && waiting.has(status) && <WaitLine wait={wait} placedAt={order.placed_at} />}
      </>
    ) : null;
  if (part === "status")
    return (
      // The ring, the state in the display face, the order's number and time,
      // then the wait. No box (ADR-094 area pass).
      <section
        aria-label={t("order.title", { number: order.number })}
        data-status={status}
        className="grid gap-3"
      >
        <div className="flex items-center gap-4">
          {status !== "rejected" && status !== "cancelled" && <StatusRing status={status} mark={readyMark} />}
          <div className="grid min-w-0 gap-0.5">
            <h2 className="display-face text-large leading-[1.15] font-semibold" data-testid="order-phase">
              {t(`order.steps.${status}`)}
            </h2>
            <p className="text-muted text-label">
              {t("order.title", { number: order.number })} ·{" "}
              <span className="whitespace-nowrap">
                {t("order.placedAt", { time: formatTime(new Date(order.placed_at)) })}
              </span>
            </p>
          </div>
        </div>
        {statusBlock}
      </section>
    );
  return (
    <article
      className="border-line border-t pt-4"
      data-testid="order"
      data-order-number={order.number}
      data-status={status}
    >
      <div className="flex items-baseline justify-between gap-3">
        {/* «Ձեր պատվերը» is a section heading; an earlier round is a row: «Պատվեր 41» at 17 px. */}
        <Title className={latest ? SECTION_TITLE : "text-name font-semibold"}>
          {latest ? t("cart.title") : t("order.title", { number: order.number })}
        </Title>
        {!latest && (
          <span className="text-muted text-label font-semibold">
            {t(`order.steps.${status === "rejected" || status === "cancelled" ? "received" : status}`)}
          </span>
        )}
      </div>
      {!latest && (
        <p className="text-muted text-label">
          <span className="whitespace-nowrap">
            {t("order.placedAt", { time: formatTime(new Date(order.placed_at)) })}
          </span>
        </p>
      )}
      {part === "all" && statusBlock}
      <ul className="mt-2">
        {lines.map((l) => {
          const name = localized(l.name_i18n, locale as Locale);
          const left = l.quantity - l.cancelled_quantity;
          const mods = l.order_item_modifiers
            .map((m) => localized(m.name_i18n, locale as Locale))
            .filter((m) => m !== null);
          return (
            <li
              key={l.id}
              className="border-line grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b py-2.5 last:border-b-0"
            >
              <span
                className={`text-body leading-snug font-semibold [overflow-wrap:anywhere] ${left === 0 ? "text-muted line-through" : ""}`}
              >
                <span className="num">
                  {l.cancelled_quantity > 0 && left > 0 ? (
                    <s className="text-muted mr-1">{l.quantity}</s>
                  ) : null}
                  {left > 0 ? left : l.quantity}
                </span>
                {" × "}
                {name ? <Txt value={name} locale={locale as Locale} /> : null}
              </span>
              <span className="num text-body text-right font-semibold whitespace-nowrap">
                {left > 0 ? formatAmd(l.line_total, locale as Locale) : t("order.lineCancelled")}
              </span>
              {l.item_id && details?.[l.item_id] && (
                <span className="text-soft text-label col-start-1 break-words" data-testid="line-detail">
                  {details[l.item_id]}
                </span>
              )}
              {substituteOf(l.substitution, locale) && (
                <span className="text-muted text-body col-start-1 font-semibold" data-testid="line-sub">
                  {t("menu.withSub", { to: substituteOf(l.substitution, locale) ?? "" })}
                </span>
              )}
              {mods.length > 0 && (
                <span className="text-muted text-label col-start-1">
                  {mods.map((m, i) => (
                    <span key={i}>
                      {i > 0 ? ", " : null}
                      <Txt value={m} locale={locale as Locale} />
                    </span>
                  ))}
                </span>
              )}
              {l.note && <span className="text-muted text-label col-start-1 break-words">{l.note}</span>}
              {l.cant_make_at && cantMake?.db && (
                <CantMakeNote
                  db={cantMake.db}
                  lineId={l.id}
                  dishes={cantMake.dishes}
                  onAdd={cantMake.onAdd ? (itemId) => cantMake.onAdd?.(order, itemId) : undefined}
                />
              )}
            </li>
          );
        })}
      </ul>
      {!oneLine && (
        <div className="text-name flex items-baseline justify-between py-4 font-semibold">
          <span>{t("order.total")}</span>
          <span className="num">{formatAmd(voided ? 0 : order.total, locale as Locale)}</span>
        </div>
      )}
      {onRepeat && !voided && repeatLines(order).length > 0 && (
        <p className={latest ? "-mt-1 pb-4" : oneLine ? "pt-2 pb-2" : "-mt-2 pb-2"}>
          <button
            type="button"
            onClick={() => onRepeat(order)}
            className="rounded-pill text-ink hover:bg-chip text-label inline-flex min-h-11 items-center gap-2 border [border-color:var(--guest-line-strong)] px-4 font-semibold"
          >
            <RotateCcw size={16} aria-hidden />
            {t("order.sameAgain")}
          </button>
        </p>
      )}
    </article>
  );
}

// The order status page: the guest's orders at this table (read through RLS),
// newest first, live over the guest's Realtime channel with a 10-second
// safety poll, plus "call the waiter" and "ask for the bill".
// Its column and bar are the cart's too (ui.tsx).
export { ORDER_BAR, ORDER_COLUMN };

export function OrderStatusView({
  tableId,
  token = null,
  menuHref,
  vapidPublicKey = null,
  wait = null,
  details,
  dishes = [],
  pairs = {},
  cantMakeDishes,
}: {
  tableId: string;
  /** The table's QR token: the waiter's choices work before any order from this phone. */
  token?: string | null;
  menuHref: string;
  /** Dishes to recommend while the order cooks, best first (photos before none). */
  dishes?: OrbitDish[];
  /** The café's own "ordered together" pairs, by dish id (ADR-060). */
  pairs?: Record<string, string[]>;
  vapidPublicKey?: string | null;
  /** The café's usual wait (ADR-060); null when it can't say, or the kitchen set its own. */
  wait?: WaitRange | null;
  /** Descriptions of same-named dishes by dish id (view-model sameNameDetails). */
  details?: Record<string, string>;
  /** Name and price of every dish, by id: for the replacement dishes of ADR-081. */
  cantMakeDishes?: Dishes;
}) {
  const { t, locale } = useGuestI18n();
  const [db] = useState<Db | null>(() => (typeof window === "undefined" ? null : getBrowserClient()));
  const [guestSessionId, setGuestSessionId] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "none">("loading");
  const [slow, setSlow] = useState(false);
  const [told, setTold] = useState<{ kind: "error" | "unsent"; key: number } | null>(null);
  // Just sent, not yet read back: bridges the moment before the next refresh.
  const [sentKinds, setSentKinds] = useState<ReadonlySet<ServiceKind>>(() => new Set());
  const [now, setNow] = useState(() => Date.now());
  const billButton = useRef<HTMLButtonElement>(null);
  const payPanel = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<Request["kind"] | null>(null);
  const [choosing, setChoosing] = useState(false);
  // Requests with no answer yet: kept in storage, retried, never shown as sent.
  // Read in the browser only; requests left unsent before a reload come back here.
  const [unsent, setUnsent] = useState<PendingRequest[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return (["call_waiter", "bring_bill"] as const)
        .map((k) => loadRequest(window.localStorage, tableId, k))
        .filter((r): r is PendingRequest => r !== null);
    } catch {
      return [];
    }
  });
  const sending = useRef(false);
  const [people, setPeople] = useState(1);
  // The bottom bar's Waiter: two choices above the bar (call, or ask for the bill).
  const [waiterOpen, setWaiterOpen] = useState(false);
  const menuWaiter = useCallWaiter();
  const router = useRouter();

  useEffect(() => {
    if (!db) return;
    let gone = false;
    const timer = setTimeout(() => !gone && setSlow(true), 300);
    void (async () => {
      const id = await findGuestSession(db, tableId);
      if (gone) return;
      if (!id) {
        setPhase("none");
        return;
      }
      setGuestSessionId(id);
      const loaded = await load(db, id);
      if (gone) return;
      setData(loaded);
      setPhase("ready");
    })();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [db, tableId]);

  const refresh = useCallback(() => {
    if (!db || !guestSessionId) return;
    void load(db, guestSessionId).then((loaded) => {
      if (!loaded) return;
      setData(loaded);
      setNow(Date.now());
      setSentKinds(new Set());
    });
  }, [db, guestSessionId]);

  const active = useMemo(
    () => (data ? data.orders.some(isActive) || data.requests.some((r) => r.status !== "resolved") : false),
    [data],
  );

  // A failed request's note leaves after a few seconds.
  useEffect(() => {
    if (told?.kind !== "error") return;
    const timer = setTimeout(() => setTold(null), 6000);
    return () => clearTimeout(timer);
  }, [told]);

  // The «waiter is on the way» line leaves by itself after a while.
  const requests = data?.requests;
  useEffect(() => {
    if (!requests) return;
    const at = nextExpiry(requests, Date.now());
    if (at === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, at - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [requests, now]);

  // The bill panel opens below the buttons, often under the fold: bring it in view.
  useEffect(() => {
    if (!choosing) return;
    payPanel.current?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [choosing]);

  // "Ready": a check slides in before the headline, and if it became ready
  // while the guest watched, a big spark bursts from it.
  const top = data?.orders[0];
  const topStatus = top ? displayStatus(top) : null;
  const seen = useRef<DisplayStatus | null>(null);
  const banner = useRef<HTMLSpanElement>(null);
  useEffect(() => warmMotion(), []);
  useEffect(() => {
    const was = seen.current;
    seen.current = topStatus;
    if (topStatus === "ready" && was !== null && was !== "ready") sparkFrom(banner.current, "big");
  }, [topStatus]);
  const channel = useGuestChannel({ supabase: db, guestSessionId, refresh, poll: active && !data?.closed });

  // One attempt at a saved request. The database keeps one open request per
  // table and kind, so a repeat after a lost answer never rings twice.
  const attemptSend = useCallback(
    async (req: PendingRequest): Promise<"sent" | "offline" | "failed"> => {
      if (!db || !guestSessionId) return "offline";
      const { error, status } = await db
        .schema("api")
        .rpc("guest_service_request", {
          p_guest_session_id: guestSessionId,
          p_kind: req.kind,
          ...(req.payment ? { p_payment_preference: req.payment } : {}),
        })
        .abortSignal(AbortSignal.timeout(15_000))
        .then(
          (r) => r,
          () => ({ error: { message: "network" }, status: 0 }),
        );
      const done = (r: "sent" | "failed") => {
        clearRequest(window.localStorage, tableId, req.kind);
        setUnsent((list) => list.filter((x) => x.kind !== req.kind));
        return r;
      };
      if (!error) return done("sent");
      return classifyOrderError({ status, error }).kind === "offline" ? "offline" : done("failed");
    },
    [db, guestSessionId, tableId],
  );

  const ask = async (kind: Request["kind"], payment?: "card" | "cash") => {
    if (!db || !guestSessionId) return;
    if (choosing) {
      setChoosing(false);
      // The panel with the focused button is going away: keep focus on the opener.
      billButton.current?.focus({ preventScroll: true });
    }
    setAsking(kind);
    let req: PendingRequest = { kind, payment: payment ?? null, createdAt: new Date().toISOString() };
    try {
      req = beginRequest(window.localStorage, tableId, kind, payment ?? null);
    } catch {
      // storage blocked: still send, just without the saved copy
    }
    const result = await attemptSend(req);
    setAsking(null);
    if (result === "offline") {
      setUnsent((list) => [...list.filter((x) => x.kind !== kind), req]);
      setTold({ kind: "unsent", key: Date.now() });
      return;
    }
    if (result === "failed") setTold({ kind: "error", key: Date.now() });
    else {
      setTold(null);
      setSentKinds((s) => new Set(s).add(kind));
      refresh();
    }
  };

  const retryUnsent = useCallback(async () => {
    if (sending.current || !guestSessionId) return;
    sending.current = true;
    try {
      for (const req of unsent) {
        const result = await attemptSend(req);
        if (result === "sent") {
          setTold(null);
          setSentKinds((s) => new Set(s).add(req.kind));
          refresh();
        } else if (result === "failed") setTold({ kind: "error", key: Date.now() });
      }
    } finally {
      sending.current = false;
    }
  }, [unsent, guestSessionId, attemptSend, refresh]);

  const hasUnsent = unsent.length > 0;
  useEffect(() => {
    if (!hasUnsent || !guestSessionId) return;
    const retry = () => void retryUnsent();
    window.addEventListener("online", retry);
    const interval = setInterval(retry, RETRY_MS);
    retry();
    return () => {
      window.removeEventListener("online", retry);
      clearInterval(interval);
    };
  }, [hasUnsent, guestSessionId, retryUnsent]);

  // Game rewards (ADR-075) belong to the newest order and this guest session.
  const latestOrderId = data?.orders?.[0]?.id ?? null;
  const rewardCtx = useMemo(
    () =>
      db && guestSessionId && latestOrderId
        ? { db: db as unknown as SupabaseClient, guestSessionId, orderId: latestOrderId }
        : null,
    [db, guestSessionId, latestOrderId],
  );

  if (phase === "loading") {
    return slow ? (
      <main
        className={`mx-auto w-full ${ORDER_BAR} flex-1 animate-pulse px-4 pt-5 md:px-8 md:pt-10`}
        aria-busy="true"
      >
        <div className="rounded-chip bg-mist h-10 w-2/3" />
        <div className="mt-6 grid gap-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-chip bg-mist h-7 w-1/2" />
          ))}
        </div>
      </main>
    ) : (
      <main className="flex-1" aria-busy="true" />
    );
  }

  const orders = data?.orders ?? [];
  if (phase === "none" || orders.length === 0) {
    // One headline, one sentence, one 56 px way back to the menu (benchmark
    // §2.3 empty states), and the bottom bar, so the waiter and the bill are
    // one tap away even before ordering from this phone.
    const emptyDock: DockItem[] = [
      { key: "menu", label: t("nav.menu"), icon: <UtensilsCrossed size={24} aria-hidden />, href: menuHref },
      { key: "order", label: t("nav.order"), icon: <ReceiptText size={24} aria-hidden />, current: true },
      ...(token
        ? [
            {
              key: "waiter",
              label: t("nav.waiter"),
              icon: <ConciergeBell size={24} aria-hidden />,
              expanded: menuWaiter.state === "confirm" || menuWaiter.state === "sending",
              onClick: menuWaiter.ask,
            },
          ]
        : []),
    ];
    return (
      <main data-order-empty="" className={`mx-auto w-full ${ORDER_BAR} flex-1 px-4 md:px-8 ${DOCK_SPACE}`}>
        <OrderEmpty
          title={t("order.empty")}
          sentence={t("order.emptyHint")}
          menuHref={menuHref}
          menuLabel={t("order.toMenu")}
        />
        <GuestDock
          items={emptyDock}
          above={
            token && menuWaiter.state !== "idle" ? <CallWaiterPrompt token={token} tableId={tableId} /> : null
          }
        />
      </main>
    );
  }

  const [latest, ...earlier] = orders;
  const closed = data?.closed ?? false;
  const open = new Set((data?.requests ?? []).filter((r) => r.status !== "resolved").map((r) => r.kind));
  const latestStatus = latest ? displayStatus(latest) : null;
  const grand = orders
    .filter((o) => o.status !== "rejected" && o.status !== "cancelled")
    .reduce((s, o) => s + o.total, 0);
  // The page's secondary buttons: the page colour inside a 3:1 outline, 48 px, never wrapping.
  const secondary =
    "min-h-12 rounded-pill border border-[var(--guest-line-strong)] bg-page px-4 text-body font-semibold transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-60 aria-pressed:bg-chip";
  // The two request buttons: 52 px, white text 5.5:1 or better on their colour.
  const shimmer = "min-h-[52px] w-full px-4 text-body font-semibold disabled:opacity-60";
  // Back to the menu with an earlier round in the cart (this table's cart).
  const repeat = (order: Order) => {
    const newId = () =>
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    addToCart(cartKey(order.location_id, tableId), repeatLines(order), newId);
    try {
      window.sessionStorage.setItem(OPEN_CART_KEY, "1");
    } catch {
      // storage blocked: the menu shows its cart bar instead
    }
    router.push(menuHref);
  };
  // One dish from a "can't make" note: into this table's cart, then the menu to confirm.
  const addDish = (order: Order, itemId: string) => {
    const newId = () =>
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    addToCart(
      cartKey(order.location_id, tableId),
      [{ itemId, modifierIds: [], quantity: 1, note: "" }],
      newId,
    );
    try {
      window.sessionStorage.setItem(OPEN_CART_KEY, "1");
    } catch {
      // storage blocked: the menu shows its cart bar instead
    }
    router.push(menuHref);
  };
  const cantMake = { db, dishes: cantMakeDishes, onAdd: closed ? undefined : addDish };
  const stepButton = `${STEP} size-12`;
  // What the guest has asked for and what came of it: a banner above the bottom
  // bar, so it is never behind it. One live region; its lines change in place.
  const lines = closed ? [] : serviceLines(data?.requests ?? [], now, sentKinds);
  const notes: { key: string; text: string; tone: "ok" | "alert" }[] = [
    ...(hasUnsent ? [{ key: "unsent", text: t("order.notSent"), tone: "alert" as const }] : []),
    ...(told?.kind === "error"
      ? [{ key: `error${told.key}`, text: t("order.requestFailed"), tone: "alert" as const }]
      : []),
    ...lines.map((l) => ({
      key: l,
      text: t(
        l === "billOpen" ? "order.billTold" : l === "callAnswered" ? "order.waiterOnWay" : "order.waiterTold",
      ),
      tone: "ok" as const,
    })),
  ];
  const status = (
    <div
      role="status"
      aria-live="polite"
      data-testid="service-status"
      className={
        notes.length === 0
          ? "empty:hidden"
          : "text-ink lg:bg-page lg:shadow-float lg:rounded-feature pointer-events-auto grid gap-2 py-1 lg:px-4 lg:py-3"
      }
    >
      {notes.map((n) => (
        <p
          key={n.key}
          className={`m-0 flex items-center gap-2 px-1 font-semibold ${n.tone === "ok" ? "text-success" : "text-alert"}`}
        >
          {n.tone === "ok" && <CheckIcon />}
          {n.text}
        </p>
      ))}
      {hasUnsent && (
        <button type="button" className={`${secondary} w-full`} onClick={() => void retryUnsent()}>
          {t("order.retryRequest")}
        </button>
      )}
    </div>
  );
  const showGames = !closed && latestStatus !== "rejected" && latestStatus !== "cancelled";
  const smooth = (): ScrollBehavior =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  // The bottom bar (ADR-052): back to the menu, this order, the games while
  // waiting, and the waiter. Its Waiter item is the same request as the
  // button below the order, so it reads «Մատուցող», not the button's words.
  const dock: DockItem[] = [
    { key: "menu", label: t("nav.menu"), icon: <UtensilsCrossed size={24} aria-hidden />, href: menuHref },
    {
      key: "order",
      label: t("nav.order"),
      icon: <ReceiptText size={24} aria-hidden />,
      current: true,
      onClick: () => window.scrollTo({ top: 0, behavior: smooth() }),
    },
    ...(showGames
      ? [
          {
            key: "games",
            label: t("nav.games"),
            icon: <Gamepad2 size={24} aria-hidden />,
            onClick: () =>
              document.getElementById("games")?.scrollIntoView({ behavior: smooth(), block: "start" }),
          },
        ]
      : []),
    ...(!closed
      ? [
          {
            key: "waiter",
            label: t("nav.waiter"),
            icon: <ConciergeBell size={24} aria-hidden />,
            expanded: waiterOpen,
            disabled: asking !== null,
            onClick: () => setWaiterOpen((o) => !o),
          },
        ]
      : []),
  ];

  const row =
    "border-line flex min-h-14 w-full items-center gap-3 border-b px-1 text-left text-body font-semibold last:border-b-0 disabled:opacity-60";
  const waiterChoices = waiterOpen && !closed && (
    <div role="group" aria-label={t("nav.waiter")} className="text-ink pointer-events-auto lg:hidden">
      <button
        type="button"
        className={row}
        disabled={asking !== null}
        aria-pressed={open.has("call_waiter")}
        onClick={() => {
          setWaiterOpen(false);
          void ask("call_waiter");
        }}
      >
        <ConciergeBell size={22} aria-hidden />
        <span className="min-w-0 flex-1">{t("order.callWaiter")}</span>
      </button>
      <button
        type="button"
        className={row}
        disabled={asking !== null}
        onClick={() => {
          setWaiterOpen(false);
          setChoosing(true);
        }}
      >
        <ReceiptText size={22} aria-hidden />
        <span className="min-w-0 flex-1">{t("order.askBill")}</span>
        <ChevronRight size={20} aria-hidden className="text-muted" />
      </button>
    </div>
  );

  return (
    // The whole screen at every width (the owner, 5 Dec): a phone's full
    // width, and from 1024 px the café bar's 1440 px, so on a computer the
    // order, «You could add» (in its wide orbit layout) and the games run
    // from left to right like the menu, not in a narrow column.
    <main
      data-order-page=""
      className={`mx-auto w-full ${ORDER_BAR} flex-1 px-4 pt-5 md:px-8 md:pt-8 ${notes.length > 0 ? DOCK_SPACE_TALL : DOCK_SPACE}`}
    >
      <div className="grid gap-6 lg:gap-8">
        <div className="order-2 min-w-0">
          {latest && (
            <OrderCard
              order={latest}
              latest
              part="lines"
              details={details}
              onRepeat={closed ? undefined : repeat}
              cantMake={cantMake}
            />
          )}
          {channel === "down" && (
            <p className="text-muted text-label -mt-2 mb-3">{t("order.reconnecting")}</p>
          )}
          <p className="sr-only" role="status" aria-live="polite">
            {latestStatus
              ? t(
                  `order.steps.${latestStatus === "rejected" || latestStatus === "cancelled" ? "received" : latestStatus}`,
                )
              : null}
          </p>

          {closed ? (
            <div className="my-4">
              <Notice tone="calm">{t("order.tableClosed")}</Notice>
            </div>
          ) : (
            <>
              {db && guestSessionId && latestStatus && waiting.has(latestStatus) && (
                <NotifyReady db={db} guestSessionId={guestSessionId} vapidPublicKey={vapidPublicKey} />
              )}
              <div className="grid gap-2 min-[420px]:grid-cols-2 min-[420px]:gap-3">
                {/* Magic UI's Shimmer Button (src/components/magicui), one colour
                    each (owner, 6 Dec): green calls the waiter, indigo asks
                    for the bill; a check shows the request is on its way. */}
                <ShimmerButton
                  type="button"
                  background="#047857"
                  shimmerDuration="3.5s"
                  className={shimmer}
                  aria-pressed={open.has("call_waiter")}
                  disabled={asking !== null}
                  onClick={() => void ask("call_waiter")}
                >
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {open.has("call_waiter") ? (
                      <Check size={18} strokeWidth={3} aria-hidden />
                    ) : (
                      <ConciergeBell size={18} aria-hidden />
                    )}
                    {t("order.callWaiter")}
                  </span>
                </ShimmerButton>
                <ShimmerButton
                  type="button"
                  background="#4338ca"
                  shimmerDuration="4s"
                  className={shimmer}
                  aria-pressed={open.has("bring_bill")}
                  disabled={asking !== null}
                  aria-expanded={choosing}
                  ref={billButton}
                  onClick={() => setChoosing((x) => !x)}
                >
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {open.has("bring_bill") ? (
                      <Check size={18} strokeWidth={3} aria-hidden />
                    ) : (
                      <ReceiptText size={18} aria-hidden />
                    )}
                    {t("order.askBill")}
                  </span>
                </ShimmerButton>
              </div>
              {choosing && (
                <div
                  role="group"
                  aria-label={t("order.payTitle")}
                  data-testid="pay-choice"
                  ref={payPanel}
                  className="mt-3 grid scroll-mb-[calc(110px+env(safe-area-inset-bottom,0px))] gap-2"
                >
                  {grand > 0 && (
                    <div className="border-line mb-2 grid gap-2 border-y py-4" data-testid="split">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="font-semibold">{t("order.splitLabel")}</span>
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            className={stepButton}
                            aria-label={t("order.splitFewer")}
                            disabled={people <= 1}
                            onClick={() => setPeople((n) => Math.max(1, n - 1))}
                          >
                            <MinusIcon />
                          </button>
                          <output className="num min-w-[5.5rem] text-center font-semibold" aria-live="polite">
                            {t("order.splitPeople", { count: people })}
                          </output>
                          <button
                            type="button"
                            className={stepButton}
                            aria-label={t("order.splitMore")}
                            disabled={people >= MAX_PEOPLE}
                            onClick={() => setPeople((n) => Math.min(MAX_PEOPLE, n + 1))}
                          >
                            <PlusIcon />
                          </button>
                        </span>
                      </div>
                      {people > 1 && (
                        <p
                          className="num text-ink text-[2rem] leading-[1.1] font-bold"
                          data-testid="split-share"
                        >
                          {t("order.splitEach", {
                            amount: formatAmd(shareOf(grand, people), locale as Locale),
                          })}
                        </p>
                      )}
                      <p className="text-muted text-label">{t("order.splitNote")}</p>
                    </div>
                  )}
                  <p className="m-0 font-semibold">{t("order.payTitle")}</p>
                  <div className="grid grid-cols-2 gap-2 min-[420px]:gap-3">
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => void ask("bring_bill", "card")}
                    >
                      {t("order.payCard")}
                    </button>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => void ask("bring_bill", "cash")}
                    >
                      {t("order.payCash")}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="text-accent-text min-h-12 justify-self-start font-semibold"
                    onClick={() => {
                      setChoosing(false);
                      billButton.current?.focus({ preventScroll: true });
                    }}
                  >
                    {t("order.payBack")}
                  </button>
                </div>
              )}
            </>
          )}

          {earlier.length > 0 && (
            // Folded by default (owner, 6 Dec: less on the page): one row with
            // the count and the table's total; it opens in place.
            <details className="group mt-6" data-testid="earlier-orders">
              <summary className="border-line flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 border-t pt-3 [&::-webkit-details-marker]:hidden">
                <span id="earlier-orders" className={SECTION_TITLE}>
                  {t("order.earlier")} <span className="bg-chip text-muted num rounded-pill ms-1 px-2 align-middle text-label">{earlier.length}</span>
                </span>
                <span className="inline-flex items-center gap-2 font-semibold">
                  <span className="num">{formatAmd(grand, locale as Locale)}</span>
                  <ChevronRight
                    size={18}
                    aria-hidden
                    className="transition-transform duration-200 group-open:rotate-90"
                  />
                </span>
              </summary>
              <div className="mt-3 grid gap-4">
                {earlier.map((o) => (
                  <OrderCard
                    key={o.id}
                    order={o}
                    latest={false}
                    details={details}
                    onRepeat={closed ? undefined : repeat}
                    cantMake={cantMake}
                  />
                ))}
                <div className="border-line text-name flex items-baseline justify-between border-t pt-4 font-semibold">
                  <span>{t("order.allRounds")}</span>
                  <span className="num">{formatAmd(grand, locale as Locale)}</span>
                </div>
              </div>
            </details>
          )}
        </div>
        <aside
          className="order-1 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5"
          aria-label={t("order.status")}
        >
          {latest && <OrderCard order={latest} latest part="status" wait={wait} readyMark={banner} />}
        </aside>
      </div>
      {/* 32 px each side of the hairline, the page's one section gap. */}
      <div className="border-line mt-8 border-t pt-8">
        <Rise>
          <RecommendedCard
            dishes={dishes}
            menuHref={menuHref}
            onAdd={closed || !latest ? undefined : (itemId) => addDish(latest, itemId)}
            pairs={pairs}
            locationId={latest?.location_id ?? null}
            ordered={orders.flatMap((o) => o.order_items.flatMap((l) => (l.item_id ? [l.item_id] : [])))}
          />
        </Rise>
      </div>
      {showGames && latestStatus !== null && (
        <div className="mt-8">
          <Rise>
            <GamesCorner
              ready={latestStatus === "ready"}
              waiting={waiting.has(latestStatus)}
              reward={rewardCtx}
            />
          </Rise>
        </div>
      )}
      <GuestDock
        items={dock}
        above={
          <>
            {waiterChoices}
            {status}
          </>
        }
      />
    </main>
  );
}
