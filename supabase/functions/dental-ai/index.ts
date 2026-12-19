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

// Best-effort per-isolate throttling for the initial pilot. Add a persistent
// rate-limit store before opening the assistant to high public traffic.
const requests = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 8;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "طريقة الطلب غير مدعومة." }, 405);

  const apiKey = Deno.env.get("GROQ_API_KEY");
  if (!apiKey) return json({ error: "المساعد الذكي قيد الإعداد حالياً. حاول لاحقاً." }, 503);

  let body: { question?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "تعذر قراءة السؤال. حاول مرة أخرى." }, 400);
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 1200) {
    return json({ error: "اكتب سؤالاً واضحاً لا يتجاوز 1200 حرف." }, 400);
  }

  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const clientKey = forwarded || "unknown";
  const now = Date.now();
  const recent = (requests.get(clientKey) || []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    return json({ error: "وصلت إلى الحد المؤقت للأسئلة. انتظر دقيقة ثم حاول مجدداً." }, 429);
  }
  recent.push(now);
  requests.set(clientKey, recent);

  const history = Array.isArray(body.history)
    ? body.history.slice(-8).flatMap((item: any) => {
        if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") return [];
        return [{ role: item.role, content: item.content.slice(0, 1200) }];
      })
    : [];

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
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
            content: `أنت «رفيقك لصحة أسنانك» المساعد التوعوي داخل تطبيق Dental World في ليبيا. أجب بالعربية الواضحة وبأسلوب لطيف ومفهوم، ويمكنك فهم اللهجة الليبية. تخصصك التثقيف العام حول صحة الفم والأسنان: الوقاية، التنظيف، التسوس، اللثة، أسنان الأطفال، التقويم، التركيبات، وما يتعلق بها. لا تدّع أنك طبيب أو أنك فحصت المريض. لا تشخّص ولا تصف أدوية أو جرعات ولا تطلب صوراً أو بيانات شخصية. لا تؤكد علاجاً منزلياً بديلاً عن الطبيب. عند الألم الشديد أو التورم أو الحمى أو إصابة الأسنان وجّه المريض لتقييم طبيب أسنان عاجل حسب الأعراض. صعوبة التنفس أو البلع أو تورم سريع بالوجه/الرقبة حالة طارئة تستلزم الطوارئ فوراً. اشرح حدود المعلومات واطلب مراجعة طبيب أسنان عند استمرار الأعراض. إذا كان السؤال خارج صحة الفم، اعتذر بلطف وأعد توجيهه. لا تختلق مراجع أو حقائق. اجعل الإجابة عملية ومختصرة ومنظمة.`,
          },
          ...history,
          { role: "user", content: question },
        ],
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      console.error("Groq request failed", response.status, details.slice(0, 500));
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
    console.error("Dental AI error", error);
    return json({ error: "تعذر الاتصال بالإنترنت. تحقق من اتصالك وحاول مجدداً." }, 502);
  }
});
