// Adapted from baby (Yu9191) siri-llm 1.6.2, MIT. See LICENSE.
const SIRI_IMAGE_MODEL_ID = "zaodian";
const SIRI_VISION_MODEL_ID = "qwenapp-apple-vqa-siri";
Object.assign(E, {
  imageInProgress: "session.response.choices[].items[].image_generator_call.in_progress",
  imagePrompt: "session.response.choices[].items[].image_generator_call.prompt.done",
  imageGenerating: "session.response.choices[].items[].image_generator_call.generating",
  imageAdded: "session.response.choices[].items[].image_generator_call.images[].added",
  imageCompleted: "session.response.choices[].items[].image_generator_call.completed",
});
function buildComposeBody({ text: body, refinements, continueUrl, contentKey = "body", session, chunkSize = 40 }) {
  const rest = `, "refinements":[${refinements.map(item => JSON.stringify(item)).join(", ")}]`;
  const siri = createSiriResponse({ continueUrl, contentKey, rest, session });
  return siri.start() + splitText(body, chunkSize).map(chunk => siri.delta(chunk)).join("") + siri.finish();
}

/**
 * 生成画图响应体：第一个 item 是 image_generator_call（排队 → 生成 → 完成的一串事件），
 * 第二个 item 是 assistant 消息，里面先是图片，再是一段文字说明。
 * @param {{url:string,width:number,height:number,prompt:string,caption:string,summary:string,continueUrl:string,session?:{id:string,resumed:boolean},now?:()=>number,uuid?:()=>string}} options
 *   url 是图片地址；prompt 是画图用的描述；caption 是显示在图片下面的文字
 * @returns {string} 完整的 SSE 文本
 */
function buildSiriImageBody({ url, width, height, prompt, caption, summary, continueUrl, session, now = () => Math.floor(Date.now() / 1000), uuid = randomUUID }) {
  const shell = envelope({ continueUrl, now, uuid, session });
  const call = (status, fields) => ({ type: "image_generator_call", image_generator_call: { ...fields, status } });
  const finished = call("completed", { tool_name: "image_generator", images: [{ url }], prompt });
  const image = { type: "image_generator_image", image_generator_image: { width, prompt, url, height } };
  const json = JSON.stringify({ content: caption, suggestions: ["", "", ""], summary });
  const message = messageItem([image, text(json)]);
  return (
    shell.opening() +
    frame(E.itemAdded, { choice_index: 0, item: call("completed", { images: [], prompt: "" }), index: 0 }) +
    frame(E.imageInProgress, { item_index: 0, choice_index: 0, item: call("in_progress", { images: [], prompt: "" }) }) +
    frame(E.imagePrompt, { item_index: 0, choice_index: 0, prompt }) +
    frame(E.imageGenerating, { item_index: 0, choice_index: 0, item: call("generating", { images: [], prompt }) }) +
    frame(E.imageAdded, { item_index: 0, image: { url }, choice_index: 0, index: 0 }) +
    frame(E.imageCompleted, { item_index: 0, choice_index: 0, item: finished }) +
    frame(E.itemDone, { choice_index: 0, item: finished, index: 0 }) +
    frame(E.itemAdded, { choice_index: 0, item: messageItem([]), index: 1 }) +
    frame(E.contentAdded, { item_index: 1, choice_index: 0, index: 0, content: image }) +
    frame(E.contentDone, { item_index: 1, choice_index: 0, index: 0, content: image }) +
    frame(E.contentAdded, { item_index: 1, choice_index: 0, index: 1, content: text("") }) +
    frame(E.delta, { item_index: 1, choice_index: 0, content_index: 1, delta: json }) +
    frame(E.valueDone, { item_index: 1, choice_index: 0, content_index: 1, value: json }) +
    frame(E.contentDone, { item_index: 1, choice_index: 0, index: 1, content: text(json) }) +
    frame(E.itemDone, { choice_index: 0, item: message, index: 1 }) +
    shell.closing([finished, message], SIRI_IMAGE_MODEL_ID)
  );
}
