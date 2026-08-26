import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Flag } from "./Flag";
import { MODES, SCOPES } from "./constants";
import { createRoom, joinRoom, useRoom } from "./api";
import type { Mode, PublicQuestion, RoomState, Scope } from "./types";

type Route =
  | { view: "home" }
  | { view: "host"; code: string }
  | { view: "join"; code: string }
  | { view: "play"; code: string };

function parseRoute(): Route {
  const hash = (window.location.hash.replace(/^#/, "") || "/").replace(/\/+$/, "") || "/";
  const host = hash.match(/^\/host\/([A-Za-z0-9]+)$/);
  if (host) return { view: "host", code: host[1].toUpperCase() };
  const join = hash.match(/^\/join\/([A-Za-z0-9]+)$/);
  if (join) return { view: "join", code: join[1].toUpperCase() };
  const play = hash.match(/^\/play\/([A-Za-z0-9]+)$/);
  if (play) return { view: "play", code: play[1].toUpperCase() };
  return { view: "home" };
}

function go(path: string) {
  window.location.hash = path === "/" ? "" : path;
}

function hostKey(code: string) {
  return `flags-host-${code}`;
}
function playerKey(code: string) {
  return `flags-player-${code}`;
}
function playerIdKey(code: string) {
  return `flags-pid-${code}`;
}

function optionLabel(question: PublicQuestion, option: PublicQuestion["options"][number]) {
  if (question.kind === "capital") return option.capitalAr || "";
  return option.nameAr || "";
}

function Scoreboard({ state, title }: { state: RoomState; title: string }) {
  return (
    <div className="board">
      <div className="section-label">{title}</div>
      {state.players.length === 0 && <p className="muted">لا يوجد أعضاء بعد.</p>}
      {state.players.map((player, index) => (
        <div className="review-item" key={player.id}>
          <div className="rank">{index + 1}</div>
          <div>
            <b>{player.name}</b>
            <div className="muted">
              هذه الجولة {player.roundScore} · الإجمالي {player.totalScore}
              {player.answered ? " · أجاب" : ""}
            </div>
          </div>
          <span className="ok">{player.totalScore}</span>
        </div>
      ))}
    </div>
  );
}

function QuestionCard({
  question,
  picked,
  onPick,
  locked,
}: {
  question: PublicQuestion;
  picked: string | null;
  onPick?: (code: string) => void;
  locked?: boolean;
}) {
  return (
    <>
      {question.kind !== "name-to-flag" && (
        <div className="flag-stage">
          <div className="flag-frame">
            <Flag
              key={question.id + question.country.flag}
              src={question.country.flag}
              fallback={question.country.flagCdn}
              alt="علم الدولة"
            />
          </div>
        </div>
      )}
      <p className="prompt">{question.prompt}</p>
      <div className="options">
        {question.options.map((option) => {
          const selected = picked === option.code;
          const right = question.revealed && option.code === question.correctCode;
          const wrong = question.revealed && selected && !right;
          return (
            <button
              key={option.code}
              className={`option ${question.kind === "name-to-flag" ? "flag-option" : ""} ${
                right ? "correct" : ""
              } ${wrong ? "wrong" : ""}`}
              onClick={() => onPick?.(option.code)}
              disabled={locked || question.revealed || Boolean(picked)}
            >
              {question.kind === "name-to-flag" ? (
                <Flag src={option.flag} fallback={option.flagCdn} alt={option.nameAr || "علم"} />
              ) : (
                optionLabel(question, option)
              )}
            </button>
          );
        })}
      </div>
      {question.revealed && (
        <div className="fact">
          <b>
            الإجابة: {question.country.nameAr}
            {question.country.capitalAr ? ` — العاصمة ${question.country.capitalAr}` : ""}
          </b>
          {question.fact ? <div>{question.fact}</div> : null}
        </div>
      )}
    </>
  );
}

function Home({ onError }: { onError: (msg: string) => void }) {
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function host() {
    setBusy(true);
    try {
      const room = await createRoom();
      localStorage.setItem(hostKey(room.code), room.hostToken);
      go(`/host/${room.code}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "تعذر إنشاء الغرفة");
    } finally {
      setBusy(false);
    }
  }

  function join() {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      onError("أدخل رمز الغرفة");
      return;
    }
    go(`/join/${code}`);
  }

  return (
    <section className="panel hero">
      <h2>غرفة مسابقة مباشرة</h2>
      <p>
        القائد ينشئ غرفة ويشارك الرمز أو الباركود. الأعضاء يدخلون بأسمائهم، ثم يبدأ القائد
        الجولات ويظهر الفائز في النهاية.
      </p>
      <div className="actions">
        <button className="primary" onClick={host} disabled={busy}>
          إنشاء غرفة للقائد
        </button>
      </div>
      <div className="section-label">لديك رمز غرفة؟</div>
      <div className="join-row">
        <input
          className="field"
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
          placeholder="مثال: 7K3M2P"
          maxLength={8}
        />
        <button className="ghost" onClick={join}>
          دخول
        </button>
      </div>
    </section>
  );
}

function HostScreen({ code }: { code: string }) {
  const hostToken = localStorage.getItem(hostKey(code));
  const { state, error, setError, act } = useRoom(code);
  const [mode, setMode] = useState<Mode>("flag-to-name");
  const [scope, setScope] = useState<Scope>("popular");
  const [qr, setQr] = useState("");
  const joinUrl = `${window.location.href.split("#")[0].replace(/index\.html$/i, "")}#/join/${code}`;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, { width: 280, margin: 1, color: { dark: "#1c2430", light: "#ffffff" } }).then(
      setQr
    );
  }, [joinUrl]);

  useEffect(() => {
    if ((state?.playerCount || 0) > 0) setError("");
  }, [state?.playerCount, setError]);

  useEffect(() => {
    if (!hostToken || state?.status !== "round_end") return;
    const timer = setTimeout(() => {
      act("continue", { hostToken }).catch(() => {});
    }, 5500);
    return () => clearTimeout(timer);
  }, [hostToken, state?.status, state?.roundNumber]);

  if (!hostToken) {
    return (
      <section className="panel">
        <p>هذه الشاشة للقائد فقط. أنشئ غرفة جديدة من الصفحة الرئيسية.</p>
        <div className="actions">
          <button className="primary" onClick={() => go("/")}>
            الصفحة الرئيسية
          </button>
        </div>
      </section>
    );
  }

  async function run(action: string, extra: object = {}) {
    try {
      await act(action, { hostToken, ...extra });
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تنفيذ الأمر");
    }
  }

  async function endAndRestart() {
    try {
      if (state?.status !== "finished") {
        const data = await act("end", { hostToken });
        if (data.state && data.state.status !== "finished") return;
      }
      const room = await createRoom();
      localStorage.setItem(hostKey(room.code), room.hostToken);
      go(`/host/${room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إنهاء اللعبة");
    }
  }

  return (
    <section className="panel">
      {error && (
        <p className="flash bad" onClick={() => setError("")}>
          {error}
        </p>
      )}
      <div className="host-grid">
        <div className="qr-box">
          {qr ? <img src={qr} alt="باركود الدخول" /> : null}
          <div className="room-code">{code}</div>
          <p className="muted">امسح الباركود أو أدخل الرمز</p>
          <button className="ghost" onClick={() => navigator.clipboard.writeText(code)}>
            نسخ الرمز
          </button>
        </div>
        <div>
          <div className="meta">
            <span>الأعضاء {state?.playerCount || 0}</span>
            <span>
              {state?.status === "lobby" && "بانتظار البدء"}
              {state?.status === "question" && `السؤال ${(state.questionIndex || 0) + 1}`}
              {state?.status === "reveal" && "كشف الإجابة"}
              {state?.status === "round_end" && `انتهت الجولة ${state.roundNumber}`}
              {state?.status === "finished" && "انتهت اللعبة"}
            </span>
          </div>
          {state && <Scoreboard state={state} title="النقاط" />}
        </div>
      </div>

      {state?.status === "lobby" || state?.status === "round_end" ? (
        <>
          <div className="section-label">نوع الجولة</div>
          <div className="grid-3">
            {MODES.map((item) => (
              <button
                key={item.id}
                className={`choice ${mode === item.id ? "active" : ""}`}
                onClick={() => setMode(item.id)}
              >
                {item.title}
                <small>{item.hint}</small>
              </button>
            ))}
          </div>
          <div className="section-label">نطاق الأسئلة</div>
          <div className="scopes">
            {SCOPES.map((item) => (
              <button
                key={item.id}
                className={`scope ${scope === item.id ? "active" : ""}`}
                onClick={() => setScope(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="actions">
            {state?.status === "lobby" && (
              <button
                className="primary"
                onClick={() => run("start", { mode, scope, length: 10 })}
                disabled={(state.playerCount || 0) < 1}
              >
                بدء الجولة
              </button>
            )}
            {state?.status === "round_end" && state.firstPlaceTied && (
              <button className="primary" onClick={() => run("continue")}>
                بدء جولة الحسم
              </button>
            )}
          </div>
          {state?.status === "round_end" && (
            <p className="muted" style={{ textAlign: "center" }}>
              {state.firstPlaceTied
                ? "تعادل في الصدارة. جولة حسم حتى يفوز لاعب واحد."
                : "يُعلن الفائز الآن."}
            </p>
          )}
          {state?.status === "lobby" && (state.playerCount || 0) < 1 && (
            <p className="muted" style={{ textAlign: "center" }}>
              انتظر حتى يدخل عضو واحد على الأقل
            </p>
          )}
        </>
      ) : null}

      {(state?.status === "question" || state?.status === "reveal") && state.question && (
        <>
          <div className="meta">
            <span>
              السؤال {state.question.ord + 1} من {state.question.total}
            </span>
            <span>
              أجاب {state.answeredCount}/{state.playerCount}
            </span>
          </div>
          <div className="progress">
            <span
              style={{
                width: `${((state.question.ord + (state.status === "reveal" ? 1 : 0)) / state.question.total) * 100}%`,
              }}
            />
          </div>
          <QuestionCard question={state.question} picked={null} locked />
          <div className="actions">
            {state.status === "question" && (
              <button className="primary" onClick={() => run("reveal")}>
                {state.answeredCount >= state.playerCount ? "كشف الإجابة" : "كشف الإجابة الآن"}
              </button>
            )}
            {state.status === "reveal" && (
              <button className="primary" onClick={() => run("next")}>
                {state.question.ord + 1 >= state.question.total ? "إنهاء الجولة" : "السؤال التالي"}
              </button>
            )}
            <button className="ghost" onClick={endAndRestart}>
              إنهاء اللعبة وإعلان الفائز
            </button>
          </div>
          {state.status === "reveal" && (
            <p className="muted" style={{ textAlign: "center" }}>
              {state.question.ord + 1 >= state.question.total
                ? "بعد النتيجة: فائز واحد يُعلن، أو جولة حسم عند التعادل."
                : "الانتقال التلقائي إلى السؤال التالي."}
            </p>
          )}
        </>
      )}

      {state?.status === "finished" && (
        <div className="winner">
          <h2 className="prompt">الفائز: {state.winner?.name}</h2>
          <p className="muted" style={{ textAlign: "center" }}>
            {state.winner ? `${state.winner.totalScore} نقطة` : ""}
          </p>
        </div>
      )}
    </section>
  );
}

function JoinScreen({ code }: { code: string }) {
  const existing = localStorage.getItem(playerKey(code));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (existing) go(`/play/${code}`);
  }, [code, existing]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const joined = await joinRoom(code, name);
      localStorage.setItem(playerKey(joined.code), joined.playerToken);
      localStorage.setItem(playerIdKey(joined.code), String(joined.playerId));
      go(`/play/${joined.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الدخول");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel hero">
      <h2>اكتب اسمك للدخول</h2>
      <p>رمز الغرفة {code}. سيظهر اسمك للقائد ولبقية الأعضاء.</p>
      {error && (
        <p className="flash bad" onClick={() => setError("")}>
          {error}
        </p>
      )}
      <input
        className="field"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="اسمك"
        maxLength={80}
        onKeyDown={(e) => e.key === "Enter" && submit()}
      />
      <div className="actions">
        <button className="primary" onClick={submit} disabled={busy}>
          دخول الغرفة
        </button>
      </div>
    </section>
  );
}

function PlayScreen({ code }: { code: string }) {
  const playerToken = localStorage.getItem(playerKey(code));
  const playerId = Number(localStorage.getItem(playerIdKey(code)) || 0);
  const { state, error, setError, act } = useRoom(code);
  const me = state?.players.find((p) => p.id === playerId);
  const [localPick, setLocalPick] = useState<string | null>(null);

  useEffect(() => {
    setLocalPick(null);
  }, [state?.question?.id, state?.status]);

  if (!playerToken) {
    go(`/join/${code}`);
    return null;
  }

  async function pick(optionCode: string) {
    setLocalPick(optionCode);
    try {
      await act("answer", { playerToken, pickedCode: optionCode });
    } catch (err) {
      setLocalPick(null);
      setError(err instanceof Error ? err.message : "تعذر إرسال الإجابة");
    }
  }

  const shownPick = localPick || (state?.question?.revealed ? me?.pickedCode ?? null : null);

  return (
    <section className="panel">
      {error && (
        <p className="flash bad" onClick={() => setError("")}>
          {error}
        </p>
      )}
      <div className="meta">
        <span>{me ? me.name : `غرفة ${code}`}</span>
        <span>
          {state?.status === "lobby" && "بانتظار بدء القائد"}
          {state?.status === "question" && `السؤال ${(state.questionIndex || 0) + 1}`}
          {state?.status === "reveal" && "الإجابة"}
          {state?.status === "round_end" && "نتيجة الجولة"}
          {state?.status === "finished" && "النتيجة النهائية"}
        </span>
      </div>
      {me && (
        <p className="muted" style={{ textAlign: "center", marginTop: 0 }}>
          نقاطك {me.totalScore}
        </p>
      )}

      {state?.status === "lobby" && (
        <p className="prompt">تم تسجيل اسمك. انتظر حتى يبدأ القائد الجولة.</p>
      )}

      {(state?.status === "question" || state?.status === "reveal") && state.question && (
        <>
          <div className="progress">
            <span
              style={{
                width: `${((state.question.ord + (state.status === "reveal" ? 1 : 0)) / state.question.total) * 100}%`,
              }}
            />
          </div>
          <QuestionCard
            question={state.question}
            picked={shownPick}
            onPick={state.status === "question" ? pick : undefined}
            locked={state.status !== "question" || Boolean(shownPick) || Boolean(me?.answered)}
          />
          {state.status === "question" && (shownPick || me?.answered) && (
            <p className="muted" style={{ textAlign: "center" }}>
              تم إرسال إجابتك. تظهر النتيجة بعد إجابة الجميع، أو عندما يكشف القائد.
            </p>
          )}
          {state.status === "reveal" && (
            <p className="muted" style={{ textAlign: "center" }}>
              {state.question.ord + 1 >= state.question.total
                ? "بعد النتيجة: فائز واحد يُعلن، أو جولة حسم عند التعادل."
                : "السؤال التالي يظهر تلقائياً."}
            </p>
          )}
        </>
      )}

      {(state?.status === "round_end" || state?.status === "finished" || state?.status === "lobby") &&
        state && <Scoreboard state={state} title={state.status === "finished" ? "الترتيب النهائي" : "النقاط"} />}

      {state?.status === "round_end" && (
        <p className="muted" style={{ textAlign: "center" }}>
          {state.firstPlaceTied
            ? "تعادل في الصدارة. جولة حسم حتى يفوز لاعب واحد."
            : "يُعلن الفائز الآن."}
        </p>
      )}

      {state?.status === "finished" && (
        <div className="winner">
          <h2 className="prompt">الفائز: {state.winner?.name}</h2>
        </div>
      )}
    </section>
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseRoute);
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => setRoute(parseRoute());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  return (
    <div className="app">
      <header className="brand">
        <button className="logo" onClick={() => go("/")} style={{ background: "none", border: 0, padding: 0 }}>
          <div className="logo-mark" aria-hidden>
            ⚑
          </div>
          <div>
            <h1>مسابقة الأعلام</h1>
          </div>
        </button>
        {route.view !== "home" && (
          <button className="ghost" onClick={() => go("/")}>
            الرئيسية
          </button>
        )}
      </header>
      {error && route.view === "home" && (
        <p className="flash bad" onClick={() => setError("")}>
          {error}
        </p>
      )}
      {route.view === "home" && <Home onError={setError} />}
      {route.view === "host" && <HostScreen code={route.code} />}
      {route.view === "join" && <JoinScreen code={route.code} />}
      {route.view === "play" && <PlayScreen code={route.code} />}
    </div>
  );
}
