const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });

// Temporary pilot protection only. This is per-isolate and is NOT a durable
// public rate limiter; add a persistent shared store before broad rollout.
const requests = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 5;
const MAX_BODY_BYTES = 12_000;
const MAX_HISTORY_MESSAGES = 6;
const MAX_HISTORY_CHARS = 6_000;
const UPSTREAM_TIMEOUT_MS = 20_000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "طريقة الطلب غير مدعومة." }, 405);

  const apiKey = Deno.env.get("GROQ_API_KEY");
  if (!apiKey) return json({ error: "المساعد الذكي قيد الإعداد حالياً. حاول لاحقاً." }, 503);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return json({ error: "حجم الرسالة أكبر من المسموح. اختصر السؤال وحاول مجدداً." }, 413);
  }

  let body: { question?: unknown; history?: unknown };
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return json({ error: "حجم الرسالة أكبر من المسموح. اختصر السؤال وحاول مجدداً." }, 413);
    }
    body = JSON.parse(rawBody);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "صيغة الطلب غير صحيحة." }, 400);
    }
  } catch {
    return json({ error: "تعذر قراءة السؤال. حاول مرة أخرى." }, 400);
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 1200) {
    return json({ error: "اكتب سؤالاً واضحاً لا يتجاوز 1200 حرف." }, 400);
  }

  // The gateway-provided address is used only as a best-effort pilot key.
  // Never treat this in-memory limit as protection against deliberate abuse.
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const clientKey = forwarded || "shared-unknown";
  const now = Date.now();
  const recent = (requests.get(clientKey) || []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    return json({ error: "وصلت إلى الحد المؤقت للأسئلة. انتظر دقيقة ثم حاول مجدداً." }, 429);
  }
  recent.push(now);
  requests.set(clientKey, recent);

  // Bound memory used by client keys in a warm function instance.
  if (requests.size > 2000) {
    for (const [key, times] of requests) {
      if (!times.some((time) => now - time < WINDOW_MS)) requests.delete(key);
      if (requests.size <= 1500) break;
    }
  }

  const history: Array<{ role: "user" | "assistant"; content: string }> = [];
  if (Array.isArray(body.history)) {
    let historyChars = 0;
    for (const item of body.history.slice(-MAX_HISTORY_MESSAGES)) {
      if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") continue;
      const remaining = MAX_HISTORY_CHARS - historyChars;
      if (remaining <= 0) break;
      const content = item.content.slice(0, Math.min(800, remaining));
      if (!content) continue;
      history.push({ role: item.role, content });
      historyChars += content.length;
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: Deno.env.get("GROQ_MODEL") || "llama-3.3-70b-versatile",
        temperature: 0.35,
        max_tokens: 650,
        messages: [
          {
            role: "system",
            content: `You are “Your Dental Health Companion”, the educational assistant inside Dental World in Libya. Detect the language of the user's latest question and ALWAYS reply in that same language: use clear, friendly Arabic (understand Libyan dialect and reply in natural Arabic) when the user writes Arabic; use natural, simple English when the user writes English. Do not force Arabic when the user asks in English. Keep the same language throughout the answer. Your role is general oral and dental health education: الوقاية، التنظيف، التسوس، اللثة، أسنان الأطفال، التقويم، التركيبات، وما يتعلق بها. لا تدّع أنك طبيب أو أنك فحصت المريض. لا تشخّص ولا تصف أدوية أو جرعات ولا تطلب صوراً أو بيانات شخصية. لا تؤكد علاجاً منزلياً بديلاً عن الطبيب. عند الألم الشديد أو التورم أو الحمى أو إصابة الأسنان وجّه المريض لتقييم طبيب أسنان عاجل حسب الأعراض. صعوبة التنفس أو البلع أو تورم سريع بالوجه/الرقبة حالة طارئة تستلزم الطوارئ فوراً. اشرح حدود المعلومات واطلب مراجعة طبيب أسنان عند استمرار الأعراض. إذا كان السؤال خارج صحة الفم، اعتذر بلطف وأعد توجيهه. لا تختلق مراجع أو حقائق. اجعل الإجابة عملية ومختصرة ومنظمة.`,
          },
          ...history,
          { role: "user", content: question },
        ],
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      console.error("Groq request failed", response.status, details.slice(0, 300));
      if (response.status === 429) return json({ error: "الخدمة المجانية مشغولة حالياً. انتظر قليلاً ثم أعد المحاولة." }, 429);
      return json({ error: "تعذر الحصول على إجابة الآن. حاول بعد قليل." }, 502);
    }

    const result = await response.json();
    const answer = result?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return json({ error: "لم تصل إجابة واضحة. أعد صياغة السؤال." }, 502);
    }
    return json({ answer: answer.trim() });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return json({ error: "استغرقت الإجابة وقتاً أطول من المعتاد. حاول مرة أخرى." }, 504);
    }
    console.error("Dental AI error", error);
    return json({ error: "تعذر الاتصال بالإنترنت. تحقق من اتصالك وحاول مجدداً." }, 502);
  } finally {
    clearTimeout(timeout);
  }
});
