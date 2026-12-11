import { classify as defaultClassify } from "./mock-ai.mjs";

export const TOPICS = ["delivery", "pricing", "other"];
export const MODEL_TIMEOUT_MS = 300;

const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };

// Проверка ввода менеджера: нужен JSON-объект с непустой строкой в поле text.
export function parseInput(raw) {
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  if (typeof body.text !== "string" || body.text.trim() === "") return null;
  return body.text;
}

// Проверка ответа модели: HTTP 200 от провайдера ещё не значит, что ответ годится.
export function parseModelOutput(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  if (!TOPICS.includes(data.topic)) return null;
  if (typeof data.draft !== "string" || data.draft.trim() === "") return null;
  return { topic: data.topic, draft: data.draft.trim() };
}

// Вызов модели с потолком ожидания. Таймер страхует и тот случай,
// когда провайдер не реагирует на сигнал отмены.
async function callModel(classify, text, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("model timeout"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([classify(text, { signal: controller.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Разбор заявки: { httpStatus, body }. Любой сбой модели — ручной разбор, а не 500.
export async function triage(raw, { classify = defaultClassify, timeoutMs = MODEL_TIMEOUT_MS, log = console } = {}) {
  const text = parseInput(raw);
  if (text === null) return { httpStatus: 400, body: { status: "invalid_input" } };

  let output;
  try {
    output = await callModel(classify, text, timeoutMs);
  } catch (error) {
    log.warn(`[triage] manual_review: model failed — ${error.message}`);
    return { httpStatus: 200, body: MANUAL_REVIEW };
  }

  const result = parseModelOutput(output);
  if (result === null) {
    log.warn(`[triage] manual_review: unusable model output — ${String(output).slice(0, 200)}`);
    return { httpStatus: 200, body: MANUAL_REVIEW };
  }
  return { httpStatus: 200, body: { status: "ready", ...result } };
}
