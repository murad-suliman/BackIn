"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { showDay, showTime } from "@/lib/dates";
import { amount, money, readCents } from "@/lib/money";
import {
  addWaiting, ask, dropWaiting, isPersonalCode, readWaiting, sendWaiting,
  type Reply, type Reward, type Service, type TillCard, type Waiting,
} from "@/lib/till";
import { t } from "@/messages/en";
import { Camera } from "./camera";
import { Field, Problem } from "./form";
import { Choices } from "./offer";

type Shop = { id: string; memberId: string; owner: boolean; services: Service[] };
type View =
  | { at: "scan" | "find" | "other" | "saved" }
  | { at: "card"; card: TillCard; code?: string }
  | { at: "unknown"; code: string }
  | { at: "reward"; card: TillCard; reward: Reward }
  | { at: "done"; card: TillCard; title: string; earned?: string | null }
  | { at: "taken"; when: string; who: string };

const words = t.till as unknown as Record<string, string>;
/** The server's status as a sentence. */
const say = (status?: string) => (status && typeof words[status] === "string" ? words[status] : t.errors.generic);

/** One tap at a time: the button stays off until the answer is there. */
function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

export function Till({ shop }: { shop: Shop }) {
  const [view, setView] = useState<View>({ at: "scan" });
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [link, setLink] = useState<"done" | "offline" | "signed_out">("done");
  const sending = useRef(false);

  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    if (readWaiting(shop.id, shop.memberId).some((w) => !w.why)) setLink(await sendWaiting(shop.id, shop.memberId));
    else setLink((now) => (now === "offline" && navigator.onLine ? "done" : now));
    setWaiting(readWaiting(shop.id, shop.memberId));
    sending.current = false;
  }, [shop.id, shop.memberId]);

  useEffect(() => {
    const offline = () => setLink("offline");
    if (navigator.onLine) void send();
    else {
      setLink("offline");
      setWaiting(readWaiting(shop.id, shop.memberId));
    }
    const timer = setInterval(send, 20_000);
    addEventListener("online", send);
    addEventListener("offline", offline);
    return () => {
      clearInterval(timer);
      removeEventListener("online", send);
      removeEventListener("offline", offline);
    };
  }, [send, shop.id, shop.memberId]);

  // Keeps this page on the phone, so it opens without internet.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((worker) => {
        const files = performance.getEntriesByType("resource").map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith("/_next/static/"));
        worker.active?.postMessage({ page: location.pathname, files: [...new Set(files.map((u) => u.pathname + u.search))] });
      })
      .catch(() => {}); // the page still works, only not without internet
  }, []);

  const opened = async (code: string) => {
    if (!isPersonalCode(code)) return setView({ at: "other" });
    const reply = await ask<Reply & TillCard>({ op: "open", shopId: shop.id, code });
    if (!reply) {
      setLink("offline");
      return setView({ at: "unknown", code });
    }
    if (reply.status === "signed_out") return location.assign("/login");
    setLink((now) => (now === "offline" ? "done" : now));
    setView(reply.id ? { at: "card", card: reply, code } : { at: "other" });
  };

  const save = (code: string, visit: { visitId: string; service: Service; cents: number }) => {
    const { visitId, service, cents } = visit;
    addWaiting(shop.id, shop.memberId, { visitId, code, serviceId: service.id, service: service.name, cents, at: new Date().toISOString() });
    setWaiting(readWaiting(shop.id, shop.memberId));
    setLink("offline");
    setView({ at: "saved" });
  };

  const scan = () => setView({ at: "scan" });
  const count = waiting.filter((w) => !w.why).length;
  return (
    <div className="flex flex-col gap-4">
      {link === "offline" && <p role="status" className="card border-2 border-ink">{t.till.offline}</p>}
      {link === "signed_out" && (
        <p role="alert" className="card">
          {t.till.signedOut}{" "}
          <Link href="/login" className="btn-link">
            {t.signIn}
          </Link>
        </p>
      )}
      {count > 0 && <p role="status" className="card font-semibold">{t.till.waiting(count)}</p>}
      {waiting.map((w) => w.why && (
        <section key={w.visitId} role="alert" className="card flex flex-col gap-2">
          <p>
            {t.till.failed(showTime(w.at), w.service)} {t.till.failedWhy[w.why]}
          </p>
          <button
            type="button"
            className="btn-link self-start"
            onClick={() => {
              dropWaiting(shop.id, shop.memberId, w.visitId);
              setWaiting(readWaiting(shop.id, shop.memberId));
            }}
          >
            {t.till.dismiss}
          </button>
        </section>
      ))}

      {view.at === "scan" && (
        <>
          <Camera onCode={opened} />
          <button type="button" className="btn btn-plain" onClick={() => setView({ at: "find" })}>
            {t.till.find}
          </button>
        </>
      )}
      {view.at === "find" && <Find shopId={shop.id} show={(card) => setView({ at: "card", card })} />}
      {view.at === "card" && <Visit shop={shop} view={view} setView={setView} save={save} />}
      {view.at === "unknown" && (
        <>
          <p>{t.till.unknown}</p>
          <SaleForm services={shop.services} submit={t.till.confirmOffline} onSale={async (sale) => save(view.code, sale)} />
        </>
      )}
      {view.at === "reward" && <UseReward owner={shop.owner} view={view} setView={setView} />}
      {view.at === "done" && (
        <section role="status" className="card flex flex-col gap-3">
          <h2 className="text-2xl font-bold">{view.title}</h2>
          {view.earned && <p className="font-semibold">{t.till.earned(view.earned)}</p>}
          <p>
            {view.card.name}: {t.card.stamps(view.card.stamps, view.card.needed)}
          </p>
          {view.card.rewards[0] && (
            <button type="button" className="btn btn-plain" onClick={() => setView({ at: "reward", card: view.card, reward: view.card.rewards[0]! })}>
              {t.till.use}
            </button>
          )}
        </section>
      )}
      {view.at === "saved" && <Message title={t.till.saved} text={t.till.savedText} />}
      {view.at === "taken" && <Message title={t.till.taken} text={t.till.takenText(view.when, view.who)} />}
      {view.at === "other" && <Message title={t.till.other} text={t.till.otherText} />}
      {view.at !== "scan" && (
        <button type="button" className={["done", "saved", "taken", "other"].includes(view.at) ? "btn" : "btn-link"} onClick={scan}>
          {view.at === "done" || view.at === "saved" ? t.till.next : view.at === "other" ? t.till.again : t.till.back}
        </button>
      )}
    </div>
  );
}

const Message = ({ title, text }: { title: string; text: string }) => (
  <section role="status" className="card flex flex-col gap-2">
    <h2 className="text-2xl font-bold">{title}</h2>
    <p>{text}</p>
  </section>
);

function Find({ shopId, show }: { shopId: string; show: (card: TillCard) => void }) {
  const [error, setError] = useState<string>();
  const [busy, run] = useBusy();
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const contact = String(new FormData(event.currentTarget).get("contact"));
    void run(async () => {
      const reply = await ask<Reply & TillCard>({ op: "find", shopId, contact });
      if (reply?.id) return show(reply);
      setError(!reply ? t.till.network : reply.status === "not_found" ? t.till.notFound : (reply.message ?? say(reply.status)));
    });
  };
  return (
    <form onSubmit={find} className="flex flex-col gap-4" noValidate>
      <p>{t.till.findLead}</p>
      <Field label={t.till.contact} name="contact" inputMode="email" autoComplete="off" autoCapitalize="none" maxLength={254} error={error} />
      <button className="btn" disabled={busy}>
        {t.till.open}
      </button>
    </form>
  );
}

type Sale = { visitId: string; service: Service; cents: number };

/** The service and the amount. Keeps one visit ID until the visit is saved, so tapping again cannot add a second one. */
function SaleForm({ services, last, submit, onSale, children }: {
  services: Service[];
  last?: string;
  submit?: string;
  onSale: (sale: Sale, form: FormData) => Promise<void>;
  children?: React.ReactNode;
}) {
  const [visitId] = useState(() => crypto.randomUUID());
  const [service, setService] = useState(services.find((s) => s.name === last) ?? services[0]!);
  const [paid, setPaid] = useState(amount(service.price_cents));
  const [error, setError] = useState<string>();
  const [busy, run] = useBusy();
  const go = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const cents = readCents(paid);
    setError(cents ? undefined : t.till.amountError);
    if (cents) void run(() => onSale({ visitId, service, cents }, form));
  };
  return (
    <form onSubmit={go} className="flex flex-col gap-4" noValidate>
      <div role="group" aria-label={t.till.paid} className="flex flex-col gap-2">
        <h2 className="font-semibold">{t.till.paid}</h2>
        {services.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === service.id}
            onClick={() => {
              setService(s);
              setPaid(amount(s.price_cents));
            }}
            className="flex min-h-13 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#b9bec9] bg-white px-4 text-start aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white"
          >
            <span>{s.name}</span>
            <span>{money(s.price_cents)}</span>
          </button>
        ))}
      </div>
      <Field label={t.till.amount} name="amount" inputMode="decimal" autoComplete="off" value={paid} onChange={(e) => setPaid(e.target.value)} error={error} />
      {children}
      {submit && (
        <button className="btn" disabled={busy}>
          {submit}
        </button>
      )}
    </form>
  );
}

function Visit({ shop, view, setView, save }: {
  shop: Shop;
  view: { card: TillCard; code?: string };
  setView: (view: View) => void;
  save: (code: string, sale: Sale) => void;
}) {
  const [card, setCard] = useState(view.card);
  const [error, setError] = useState<string>();
  const record = async ({ visitId, service, cents }: Sale, form: FormData) => {
    const approval: { reason?: string; pin?: string } = card.stampedToday ? readApproval(form) : {};
    if (card.stampedToday && !approval.reason) return setError(t.errors.reason);
    const reply = await ask({ op: "visit", visitId, cardId: card.id, serviceId: service.id, cents, ...approval });
    if (!reply) return view.code && !card.stampedToday ? save(view.code, { visitId, service, cents }) : setError(t.till.network);
    if (reply.status === "stamped") return setView({ at: "done", card: reply.card!, title: t.till.stamped, earned: reply.earned });
    if (reply.status === "already_today") {
      setError(undefined);
      return setCard(reply.card!);
    }
    setError(say(reply.status));
  };
  return (
    <>
      <section className="card flex flex-col gap-1">
        <h2 className="text-2xl font-bold">{card.name}</h2>
        <p className="font-semibold">{t.card.stamps(card.stamps, card.needed)}</p>
        <p className="text-sm text-muted">{card.last ? t.till.lastVisit(showDay(card.last.on), card.last.service) : t.till.firstVisit}</p>
      </section>
      {card.rewards.map((reward) => (
        <section key={reward.id} className="card flex flex-col gap-3 border-2 border-navy">
          <h2 className="font-semibold">{t.till.ready(reward.name)}</h2>
          <button type="button" className="btn btn-plain" onClick={() => setView({ at: "reward", card, reward })}>
            {t.till.use}
          </button>
        </section>
      ))}
      {card.stampedToday && (
        <section role="status" className="card flex flex-col gap-1">
          <h2 className="font-semibold">{t.till.already(card.name)}</h2>
          <p>{t.till.alreadyText}</p>
        </section>
      )}
      <SaleForm services={shop.services} last={card.last?.service} submit={card.stampedToday ? t.till.approveStamp : t.till.confirm} onSale={record}>
        {card.stampedToday && <Approval owner={shop.owner} reasons={t.till.extraReasons} />}
        <Problem>{error}</Problem>
      </SaleForm>
    </>
  );
}

const readApproval = (form: FormData) => ({ reason: String(form.get("reason") ?? "") || undefined, pin: String(form.get("pin") ?? "") || undefined });

/** The owner approves on the barber's phone with a PIN, or on their own phone with only a reason. */
function Approval({ owner, reasons }: { owner: boolean; reasons: string[] }) {
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <Choices label={owner ? t.till.ownerSelf : t.till.ownerLead} options={reasons} value={reason} pick={setReason} />
      <input type="hidden" name="reason" value={reason} />
      {!owner && <Field label={t.till.pin} name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} />}
      <p className="text-sm text-muted">{t.till.logged}</p>
    </div>
  );
}

function UseReward({ owner, view, setView }: { owner: boolean; view: { card: TillCard; reward: Reward }; setView: (view: View) => void }) {
  const { card, reward } = view;
  const byEmail = card.checkBy === "email";
  const [visitId] = useState(() => crypto.randomUUID());
  const [byOwner, setByOwner] = useState(false);
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, run] = useBusy();

  const sendCode = () =>
    run(async () => {
      const reply = await ask({ op: "send-code", rewardId: reward.id });
      if (reply?.status === "sent") {
        setError(undefined);
        return setSentTo(reply.to);
      }
      if (reply?.status === "email_off" || reply?.status === "code_limit") setByOwner(true);
      setError(!reply ? t.till.network : reply.status === "email_off" ? t.till.emailOff : reply.status === "code_limit" ? t.till.codeLimit : say(reply.status));
    });

  const use = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const proof = byOwner ? readApproval(form) : { check: String(form.get("check")).trim() };
    if (byOwner && !("reason" in proof && proof.reason)) return setError(t.errors.reason);
    void run(async () => {
      const reply = await ask({ op: "redeem", visitId, rewardId: reward.id, ...proof });
      if (reply?.status === "used") return setView({ at: "done", card: reply.card!, title: t.till.used });
      if (reply?.status === "already_used") return setView({ at: "taken", when: showTime(reply.at!), who: reply.by! });
      if (reply?.status === "check_locked") setByOwner(true);
      setError(
        !reply ? t.till.network
          : reply.status === "wrong_check" ? (byEmail ? t.till.wrongCode : t.till.wrongDigits)
            : reply.status === "check_locked" ? t.till.checkLocked
              : say(reply.status),
      );
    });
  };

  return (
    <form onSubmit={use} className="flex flex-col gap-4" noValidate>
      <h2 className="text-2xl font-bold">{reward.name}</h2>
      {!byOwner && !byEmail && (
        <>
          <p>{t.till.askDigits(card.name)}</p>
          <Field key="digits" label={t.till.digits} name="check" inputMode="numeric" autoComplete="off" maxLength={3} />
        </>
      )}
      {!byOwner && byEmail && (
        <>
          <p role="status">{sentTo ? t.till.codeSent(sentTo) : t.till.codeLead(card.name)}</p>
          {sentTo && <Field key="code" label={t.till.code} name="check" inputMode="numeric" autoComplete="off" maxLength={4} />}
          <button type="button" className={sentTo ? "btn-link" : "btn"} disabled={busy} onClick={sendCode}>
            {sentTo ? t.till.sendAgain : t.till.sendCode(card.name)}
          </button>
        </>
      )}
      {byOwner && <Approval owner={owner} reasons={t.till.rewardReasons} />}
      <p className="text-sm text-muted">{t.till.noStamp}</p>
      <Problem>{error}</Problem>
      {(byOwner || !byEmail || sentTo) && (
        <button className="btn" disabled={busy}>
          {byOwner ? t.till.approveReward : t.till.useReward}
        </button>
      )}
      {!byOwner && (
        <button
          type="button"
          className="btn-link"
          onClick={() => {
            setError(undefined);
            setByOwner(true);
          }}
        >
          {t.till.askOwner}
        </button>
      )}
    </form>
  );
}
