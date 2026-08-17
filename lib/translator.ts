const DEFAULT_SYSTEM_PROMPT = `你是科技与游戏资讯翻译。将输入内容忠实翻译成简体中文：
- 不增加原文没有的事实；
- 保留产品名、游戏名、版本号和账号名；
- 俚语可意译，但不要夸张；
- 只输出译文，不输出解释。`;

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

export async function translateToChinese(text: string, sourceLanguage: string) {
  if (sourceLanguage.toLowerCase().startsWith("zh")) return text;

  const endpoint = process.env.AI_BASE_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!endpoint || !apiKey || !model) {
    return `【待配置翻译服务】${text}`;
  }

  const response = await fetch(`${endpoint.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      messages: [
        { role: "system", content: DEFAULT_SYSTEM_PROMPT },
        { role: "user", content: text },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`翻译接口返回 ${response.status}`);
  }
  const payload = (await response.json()) as ChatCompletionResponse;
  const translated = payload.choices?.[0]?.message?.content?.trim();
  if (!translated) throw new Error("翻译接口没有返回文本");
  return translated;
}
