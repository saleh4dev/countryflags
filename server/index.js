import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import express from "express";
import mysql from "mysql2/promise";
import { buildRound, publicQuestion, factLine } from "./quiz.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function token() {
  return crypto.randomBytes(24).toString("hex");
}

function makeCode() {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function createPool() {
  return mysql.createPool({
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "flagsquiz",
    waitForConnections: true,
    connectionLimit: 10,
    charset: "utf8mb4",
  });
}

async function initDb(pool) {
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  for (const statement of sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) {
    await pool.query(statement);
  }
}

export function createGame(pool) {
  async function getRoom(code) {
    const [rows] = await pool.query("SELECT * FROM rooms WHERE code = ?", [
      String(code || "").toUpperCase(),
    ]);
    return rows[0] || null;
  }

  async function requireHost(code, hostToken) {
    const room = await getRoom(code);
    if (!room || room.host_token !== hostToken) throw httpError("صلاحية القائد غير صحيحة");
    return room;
  }

  async function requirePlayer(playerToken) {
    const [rows] = await pool.query(
      `SELECT p.*, r.code AS room_code FROM players p JOIN rooms r ON r.id = p.room_id WHERE p.token = ?`,
      [playerToken]
    );
    if (!rows[0]) throw httpError("اللاعب غير موجود");
    return rows[0];
  }

  async function getState(code) {
    const room = await getRoom(code);
    if (!room) return null;
    const [players] = await pool.query(
      "SELECT id, name, total_score FROM players WHERE room_id = ? ORDER BY total_score DESC, created_at ASC",
      [room.id]
    );
    let current = null;
    let roundNumber = 0;
    let totalQuestions = 0;
    let questionRevealed = false;
    const answersByPlayer = {};

    if (room.current_round_id) {
      const [roundRows] = await pool.query("SELECT * FROM rounds WHERE id = ?", [room.current_round_id]);
      const round = roundRows[0];
      if (round) {
        roundNumber = round.number;
        const [qRows] = await pool.query("SELECT * FROM questions WHERE round_id = ? ORDER BY ord ASC", [
          round.id,
        ]);
        totalQuestions = qRows.length;
        const q = qRows.find((row) => row.ord === room.current_question_ord);
        if (q && (room.status === "question" || room.status === "reveal")) {
          const payload = typeof q.payload === "string" ? JSON.parse(q.payload) : q.payload;
          const revealed = room.status === "reveal" || q.revealed === 1;
          questionRevealed = revealed;
          current = {
            id: q.id,
            ord: q.ord,
            total: totalQuestions,
            revealed,
            fact: revealed ? factLine(payload.country) : undefined,
            ...publicQuestion(payload, revealed),
          };
          const [ans] = await pool.query(
            "SELECT player_id, picked_code, correct FROM answers WHERE question_id = ?",
            [q.id]
          );
          for (const row of ans) answersByPlayer[row.player_id] = row;
        }
        const [roundScores] = await pool.query(
          `SELECT a.player_id, SUM(a.points) AS round_score
           FROM answers a JOIN questions q ON q.id = a.question_id
           WHERE q.round_id = ? GROUP BY a.player_id`,
          [round.id]
        );
        for (const row of roundScores) {
          const player = players.find((p) => p.id === row.player_id);
          if (player) player.round_score = Number(row.round_score);
        }
      }
    }

    const ranked = players.map((p) => ({
      id: p.id,
      name: p.name,
      totalScore: p.total_score,
      roundScore: p.round_score || 0,
      answered: Boolean(answersByPlayer[p.id]),
      lastCorrect: questionRevealed ? answersByPlayer[p.id]?.correct === 1 : false,
      pickedCode: questionRevealed ? answersByPlayer[p.id]?.picked_code || null : null,
    }));

    let winner = null;
    const firstPlaceTied =
      ranked.length > 1 && Number(ranked[0].totalScore) === Number(ranked[1].totalScore);
    if (room.status === "finished" && ranked.length) {
      if (!firstPlaceTied) winner = ranked[0];
    }

    return {
      code: room.code,
      status: room.status,
      mode: room.mode,
      scope: room.scope,
      roundNumber,
      totalQuestions,
      questionIndex: room.current_question_ord,
      answeredCount: Object.keys(answersByPlayer).length,
      playerCount: ranked.length,
      players: ranked,
      question: current,
      winner,
      firstPlaceTied,
    };
  }

  const autoTimers = new Map();

  function cancelAuto(roomId) {
    const timer = autoTimers.get(roomId);
    if (timer) clearTimeout(timer);
    autoTimers.delete(roomId);
  }

  function scheduleAuto(roomId, delayMs, task) {
    cancelAuto(roomId);
    const timer = setTimeout(() => {
      autoTimers.delete(roomId);
      Promise.resolve(task()).catch((err) => console.error(err));
    }, delayMs);
    autoTimers.set(roomId, timer);
  }

  async function beginRound(room, mode, scope, length = 10) {
    const [[{ n: roundCount }]] = await pool.query(
      "SELECT COUNT(*) AS n FROM rounds WHERE room_id = ?",
      [room.id]
    );
    const questions = buildRound(mode, scope, length);
    if (!questions.length) throw httpError("لا توجد أسئلة كافية لهذا النطاق");
    const [roundResult] = await pool.query(
      "INSERT INTO rounds (room_id, number, status) VALUES (?, ?, 'active')",
      [room.id, roundCount + 1]
    );
    for (let i = 0; i < questions.length; i++) {
      await pool.query(
        "INSERT INTO questions (round_id, ord, payload, correct_code, revealed) VALUES (?, ?, ?, ?, 0)",
        [roundResult.insertId, i, JSON.stringify(questions[i]), questions[i].country.code]
      );
    }
    await pool.query(
      "UPDATE rooms SET status = 'question', mode = ?, scope = ?, current_round_id = ?, current_question_ord = 0 WHERE id = ?",
      [mode, scope, roundResult.insertId, room.id]
    );
  }

  async function uniqueLeader(roomId) {
    const [players] = await pool.query(
      "SELECT id, name, total_score FROM players WHERE room_id = ? ORDER BY total_score DESC, created_at ASC, id ASC",
      [roomId]
    );
    if (!players.length) return null;
    if (players.length === 1) return players[0];
    if (Number(players[0].total_score) > Number(players[1].total_score)) return players[0];
    return null;
  }

  async function continueAfterRound(room) {
    if (room.status !== "round_end") return;
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM players WHERE room_id = ?", [room.id]);
    if (n < 1) return;
    const leader = await uniqueLeader(room.id);
    if (leader) {
      await pool.query("UPDATE rooms SET status = 'finished' WHERE id = ?", [room.id]);
      return;
    }
    await beginRound(room, room.mode, room.scope, 1);
  }

  async function markRevealed(room) {
    await pool.query("UPDATE questions SET revealed = 1 WHERE round_id = ? AND ord = ?", [
      room.current_round_id,
      room.current_question_ord,
    ]);
    await pool.query("UPDATE rooms SET status = 'reveal' WHERE id = ?", [room.id]);
    scheduleAuto(room.id, 4000, async () => {
      const current = await getRoom(room.code);
      if (current) await advanceQuestion(current);
    });
  }

  async function advanceQuestion(room) {
    if (room.status !== "reveal" && room.status !== "question") return;
    const [[{ n: total }]] = await pool.query("SELECT COUNT(*) AS n FROM questions WHERE round_id = ?", [
      room.current_round_id,
    ]);
    const nextOrd = room.current_question_ord + 1;
    if (nextOrd >= total) {
      await pool.query("UPDATE rounds SET status = 'ended' WHERE id = ?", [room.current_round_id]);
      await pool.query("UPDATE rooms SET status = 'round_end' WHERE id = ?", [room.id]);
      scheduleAuto(room.id, 5000, async () => {
        const current = await getRoom(room.code);
        if (current) await continueAfterRound(current);
      });
    } else {
      await pool.query("UPDATE rooms SET status = 'question', current_question_ord = ? WHERE id = ?", [
        nextOrd,
        room.id,
      ]);
    }
  }

  return {
    async create() {
      for (let i = 0; i < 12; i++) {
        const code = makeCode();
        if (!(await getRoom(code))) {
          const hostToken = token();
          await pool.query("INSERT INTO rooms (code, host_token, status) VALUES (?, ?, 'lobby')", [
            code,
            hostToken,
          ]);
          return { code, hostToken };
        }
      }
      throw httpError("تعذر إنشاء رمز الغرفة");
    },

    async join({ code, name }) {
      const room = await getRoom(code);
      if (!room) throw httpError("الغرفة غير موجودة");
      if (room.status === "finished") throw httpError("انتهت هذه اللعبة");
      if (room.status === "question" || room.status === "reveal") {
        throw httpError("الجولة جارية. انتظر حتى يفتح القائد الانضمام.");
      }
      const clean = String(name || "").trim().slice(0, 80);
      if (clean.length < 2) throw httpError("اكتب اسماً أوضح");
      const playerToken = token();
      try {
        const [result] = await pool.query(
          "INSERT INTO players (room_id, token, name) VALUES (?, ?, ?)",
          [room.id, playerToken, clean]
        );
        return {
          playerToken,
          playerId: result.insertId,
          name: clean,
          code: room.code,
          state: await getState(room.code),
        };
      } catch (err) {
        if (err.code === "ER_DUP_ENTRY") throw httpError("هذا الاسم مستخدم في الغرفة");
        throw err;
      }
    },

    async state({ code }) {
      const state = await getState(code);
      if (!state) throw httpError("الغرفة غير موجودة", 404);
      return { state };
    },

    async start({ code, hostToken, mode = "flag-to-name", scope = "popular", length = 10 }) {
      const room = await requireHost(code, hostToken);
      cancelAuto(room.id);
      if (room.status === "question" || room.status === "reveal") throw httpError("هناك جولة جارية");
      if (room.status === "finished") throw httpError("اللعبة انتهت");
      const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM players WHERE room_id = ?", [
        room.id,
      ]);
      if (n < 1) throw httpError("انتظر حتى يدخل عضو واحد على الأقل");
      await beginRound(room, mode, scope, length);
      return { state: await getState(code) };
    },

    async reveal({ code, hostToken }) {
      const room = await requireHost(code, hostToken);
      if (room.status !== "question") throw httpError("لا يوجد سؤال لكشفه");
      await markRevealed(room);
      return { state: await getState(code) };
    },

    async next({ code, hostToken }) {
      const room = await requireHost(code, hostToken);
      if (room.status !== "reveal" && room.status !== "question") {
        throw httpError("لا يمكن الانتقال الآن");
      }
      cancelAuto(room.id);
      await advanceQuestion(room);
      return { state: await getState(code) };
    },

    async end({ code, hostToken }) {
      const room = await requireHost(code, hostToken);
      if (room.status === "finished") throw httpError("اللعبة انتهت مسبقاً");
      cancelAuto(room.id);
      if (room.status === "lobby") {
        await pool.query("UPDATE rooms SET status = 'finished' WHERE id = ?", [room.id]);
        return { state: await getState(code) };
      }
      if (room.status === "question" || room.status === "reveal") {
        await pool.query("UPDATE rounds SET status = 'ended' WHERE id = ?", [room.current_round_id]);
        await pool.query("UPDATE rooms SET status = 'round_end' WHERE id = ?", [room.id]);
      }
      const current = await getRoom(code);
      if (current) await continueAfterRound(current);
      return { state: await getState(code) };
    },

    async continue({ code, hostToken }) {
      const room = await requireHost(code, hostToken);
      if (room.status !== "round_end") throw httpError("لا يمكن المتابعة الآن");
      cancelAuto(room.id);
      await continueAfterRound(room);
      return { state: await getState(code) };
    },

    async answer({ playerToken, pickedCode }) {
      const player = await requirePlayer(playerToken);
      const room = await getRoom(player.room_code);
      if (!room || room.status !== "question") throw httpError("لا يمكن الإجابة الآن");
      const [qRows] = await pool.query("SELECT * FROM questions WHERE round_id = ? AND ord = ?", [
        room.current_round_id,
        room.current_question_ord,
      ]);
      const question = qRows[0];
      if (!question) throw httpError("السؤال غير موجود");
      const [exists] = await pool.query("SELECT id FROM answers WHERE question_id = ? AND player_id = ?", [
        question.id,
        player.id,
      ]);
      if (exists.length) throw httpError("لقد أجبت مسبقاً");
      const correct = pickedCode === question.correct_code ? 1 : 0;
      const points = correct ? 1 : 0;
      await pool.query(
        "INSERT INTO answers (question_id, player_id, picked_code, correct, points) VALUES (?, ?, ?, ?, ?)",
        [question.id, player.id, pickedCode, correct, points]
      );
      if (points) {
        await pool.query("UPDATE players SET total_score = total_score + ? WHERE id = ?", [
          points,
          player.id,
        ]);
      }
      const [[{ n: playerCount }]] = await pool.query(
        "SELECT COUNT(*) AS n FROM players WHERE room_id = ?",
        [room.id]
      );
      const [[{ n: answeredCount }]] = await pool.query(
        "SELECT COUNT(*) AS n FROM answers WHERE question_id = ?",
        [question.id]
      );
      if (playerCount > 0 && answeredCount >= playerCount) {
        await markRevealed(room);
      }
      return { state: await getState(player.room_code) };
    },
  };
}

const app = express();
app.use(express.json());

const pool = createPool();
const game = createGame(pool);

const actions = ["create", "join", "state", "start", "reveal", "next", "end", "continue", "answer"];

app.post("/api", async (req, res) => {
  try {
    const action = req.body?.action;
    if (!actions.includes(action)) {
      return res.status(400).json({ error: "طلب غير معروف" });
    }
    const data = await game[action](req.body || {});
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "خطأ في الخادم" });
  }
});

const dist = path.join(__dirname, "..", "dist");
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method !== "GET") return next();
  if (req.path.startsWith("/api")) return next();
  res.sendFile(path.join(dist, "index.html"), (err) => {
    if (err) next();
  });
});

async function start() {
  await initDb(pool);
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`listening on ${PORT}`);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
