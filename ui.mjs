// Что показать менеджеру по ответу API. Чистая функция: её проверяет тест, а страница только рисует.
export const TOPIC_LABELS = { delivery: "Доставка", pricing: "Цена", other: "Другое" };

export function view(reply) {
  if (reply && reply.status === "ready") {
    return { topic: TOPIC_LABELS[reply.topic] ?? reply.topic, draft: reply.draft, message: "" };
  }
  if (reply && reply.status === "invalid_input") {
    return { topic: "", draft: "", message: "Введите текст заявки." };
  }
  // manual_review, ошибка сервера или сети: черновик не показываем, предыдущий стираем.
  return {
    topic: "",
    draft: "",
    message: "AI не смог разобрать эту заявку. Разберите её вручную: черновика нет, клиенту ничего не отправлено.",
  };
}
