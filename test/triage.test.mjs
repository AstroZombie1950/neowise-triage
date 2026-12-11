import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createTriageServer } from "../server.mjs";
import { view } from "../ui.mjs";

const silent = { warn() {} };
let server;
let url;

before(async () => {
  server = createTriageServer({ log: silent });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function post(body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

const MANUAL = { status: "manual_review", topic: null, draft: null };

test("корректная заявка — тема и черновик", async () => {
  const { status, json } = await post({ text: "Когда будет доставка заказа?" });
  assert.equal(status, 200);
  assert.equal(json.status, "ready");
  assert.equal(json.topic, "delivery");
  assert.ok(json.draft.trim().length > 0);
});

test("сбой модели — ручной разбор без черновика", async (t) => {
  for (const tag of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
    await t.test(tag, async () => {
      const { status, json } = await post({ text: `Сколько стоит? ${tag}` });
      assert.equal(status, 200);
      assert.deepEqual(json, MANUAL);
    });
  }
});

test("таймаут модели — ручной разбор не позже чем через ~300 мс", async () => {
  const started = performance.now();
  const { status, json } = await post({ text: "Где мой заказ? [timeout]" });
  const elapsed = performance.now() - started;
  assert.equal(status, 200);
  assert.deepEqual(json, MANUAL);
  assert.ok(elapsed < 800, `ответ через ${Math.round(elapsed)} мс, имитатор ждёт 1200 мс`);
});

test("некорректный ввод — 400 invalid_input", async (t) => {
  const cases = {
    "пустая строка": { text: "" },
    "одни пробелы": { text: "   \n" },
    "нет поля text": {},
    "text не строка": { text: 42 },
    "null вместо объекта": "null",
    "массив вместо объекта": "[]",
    "битый JSON": "{text:",
  };
  for (const [name, body] of Object.entries(cases)) {
    await t.test(name, async () => {
      const { status, json } = await post(body);
      assert.equal(status, 400);
      assert.deepEqual(json, { status: "invalid_input" });
    });
  }
});

test("страница: при сбое черновик очищается и менеджер видит сообщение", () => {
  const ok = view({ status: "ready", topic: "pricing", draft: "Спасибо за обращение." });
  assert.equal(ok.draft, "Спасибо за обращение.");
  assert.equal(ok.message, "");

  for (const reply of [MANUAL, null, { status: "server_error" }]) {
    const failed = view(reply);
    assert.equal(failed.draft, "", "предыдущий черновик не должен остаться на экране");
    assert.equal(failed.topic, "");
    assert.match(failed.message, /вручную/);
  }
});
