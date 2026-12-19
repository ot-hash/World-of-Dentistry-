import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, HeartPulse, Send, ShieldCheck, Sparkles, Stethoscope, Wifi, WifiOff } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "../contexts/LanguageContext";

type Message = { role: "user" | "assistant"; text: string };

const topicsAr = [
  { label: "طريقة تنظيف الأسنان", query: "كيف أنظف أسناني بطريقة صحيحة؟" },
  { label: "نزيف اللثة", query: "ما أسباب نزيف اللثة عند التفريش؟" },
  { label: "رائحة الفم", query: "كيف أتعامل مع رائحة الفم؟" },
  { label: "أسنان الأطفال", query: "كيف أعتني بأسنان الأطفال؟" },
  { label: "الخيط والتنظيف بين الأسنان", query: "هل أحتاج إلى خيط الأسنان؟" },
  { label: "ألم الأسنان", query: "ماذا أفعل عند ألم الأسنان؟" },
];


const topicsEn = [
  { label: "How to brush properly", query: "How should I brush my teeth correctly?" },
  { label: "Bleeding gums", query: "What can cause my gums to bleed when brushing?" },
  { label: "Bad breath", query: "How can I manage bad breath?" },
  { label: "Children's teeth", query: "How should I care for my child's teeth?" },
  { label: "Flossing and interdental cleaning", query: "Should I use dental floss?" },
  { label: "Toothache", query: "What should I do if I have a toothache?" },
];

const welcome = "أهلاً بك! أنا رفيقك لصحة أسنانك 🦷\nاسألني عن صحة الفم والأسنان، وسأحاول مساعدتك بمعلومات توعوية واضحة. تذكّر أنني لا أستبدل فحص طبيب الأسنان.";

export default function OralHealthAssistant() {
  const { isArabic } = useLanguage();
  const topics = isArabic ? topicsAr : topicsEn;
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", text: isArabic ? welcome : "Welcome! I’m your Dental World oral-health companion 🦷\\nAsk me about your teeth and gums. I share educational information, but I cannot replace a dentist." }]);
  useEffect(() => {
    setMessages(current => current.length === 1 && current[0].role === "assistant"
      ? [{ role: "assistant", text: isArabic ? welcome : "Welcome! I’m your Dental World oral-health companion 🦷\\nAsk me about your teeth and gums. I share educational information, but I cannot replace a dentist." }]
      : current);
  }, [isArabic]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);

  const sendQuestion = async (value: string) => {
    const clean = value.trim();
    if (!clean || sending) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOnline(false);
      setError(isArabic ? "يحتاج رفيقك إلى اتصال بالإنترنت حتى يتمكن من الإجابة." : "Your companion needs an internet connection to answer.");
      return;
    }

    setOnline(true);
    setError("");
    setQuestion("");
    const priorMessages = messages.slice(-8).map(message => ({ role: message.role, content: message.text }));
    setMessages(current => [...current, { role: "user", text: clean }]);
    setSending(true);

    try {
      const { data, error: invokeError } = await supabase.functions.invoke("dental-ai", {
        body: { question: clean, history: priorMessages },
      });
      if (invokeError) throw invokeError;
      if (!data?.answer || typeof data.answer !== "string") {
        throw new Error(data?.error || (isArabic ? "لم تصل إجابة من المساعد." : "The assistant did not return an answer."));
      }
      setMessages(current => [...current, { role: "assistant", text: data.answer }]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setError(message.includes("Failed to fetch")
        ? (isArabic ? "تعذر الاتصال بالمساعد. تحقق من الإنترنت وحاول مجدداً." : "Could not connect. Check your internet connection and try again.")
        : (message || (isArabic ? "حدث خطأ مؤقت. حاول مرة أخرى بعد قليل." : "A temporary error occurred. Please try again shortly.")));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendQuestion(question);
  };

  return (
    <main dir={isArabic ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 px-4 py-6 text-slate-800 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-teal-800 hover:text-teal-950"><ArrowRight size={18}/> {isArabic ? "العودة إلى Dental World" : "Back to Dental World"}</Link>
        <section className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#073b42] via-[#0f5960] to-[#087e82] p-5 text-white shadow-xl sm:p-9">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-teal-50"><Sparkles size={15}/> {isArabic ? "Dental World · مساعد ذكي" : "Dental World · AI Assistant"}</span>
              <h1 className="mt-4 text-3xl font-black leading-tight sm:text-4xl">{isArabic ? "رفيقك لصحة أسنانك" : "Your Oral Health Companion"}</h1>
              <p className="mt-3 text-sm leading-8 text-teal-50 sm:text-base">{isArabic ? "مساعد توعوي ذكي يجيب عن أسئلتك حول الفم والأسنان، ويعمل عند الاتصال بالإنترنت." : "An AI educational assistant for questions about teeth and gums. Available online."}</p>
              <div className="mt-5 flex flex-wrap gap-3 text-xs font-bold text-teal-50">
                <span className="inline-flex items-center gap-2"><ShieldCheck size={15}/> {isArabic ? "توعية صحية مسؤولة" : "Responsible health education"}</span>
                <span className="inline-flex items-center gap-2"><HeartPulse size={15}/> {isArabic ? "إرشادات عامة" : "General guidance"}</span>
                <span className="inline-flex items-center gap-2"><Stethoscope size={15}/> {isArabic ? "لا يغني عن الطبيب" : "Not a substitute for a dentist"}</span>
              </div>
            </div>
            <img src="/dental-assistant-mascot.svg" alt={isArabic ? "شخصية رفيقك لصحة أسنانك" : "Your Oral Health Companion"} className="mx-auto h-40 w-40 rounded-[2rem] border-4 border-white/30 object-cover shadow-2xl sm:mx-0 sm:h-48 sm:w-48" />
          </div>
        </section>

        <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
          <section className="overflow-hidden rounded-[1.7rem] border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-black text-slate-900">{isArabic ? "تحدث مع رفيقك" : "Chat with your companion"}</h2>
                <p className="mt-1 text-xs leading-6 text-slate-500">{isArabic ? "اسأل بطريقتك، ويمكنك متابعة الحديث بسؤال آخر." : "Ask in your own words and continue with follow-up questions."}</p>
              </div>
              <span className={online ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700" : "inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700"}>
                {online ? <Wifi size={14}/> : <WifiOff size={14}/>} {online ? (isArabic ? "متصل بالإنترنت" : "Online") : (isArabic ? "غير متصل" : "Offline")}
              </span>
            </div>
            <div className="flex min-h-[340px] flex-col gap-4 p-4 sm:p-6" aria-live="polite">
              {messages.map((message, index) => (
                <div key={index} className={message.role === "user" ? "mr-auto max-w-[88%] rounded-2xl rounded-bl-md bg-teal-700 px-4 py-3 text-sm leading-7 text-white" : "ml-auto flex max-w-[96%] items-start gap-3"}>
                  {message.role === "assistant" && <img src="/dental-assistant-mascot.svg" alt="" className="mt-1 h-10 w-10 shrink-0 rounded-xl object-cover" />}
                  {message.role === "assistant" ? <div className="rounded-2xl rounded-br-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-8 text-slate-700">{message.text.split("\n").map((line, lineIndex) => <p key={lineIndex}>{line}</p>)}</div> : message.text}
                </div>
              ))}
              {sending && <div className="mr-12 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">{isArabic ? "رفيقك يفكر في الإجابة..." : "Your companion is thinking..."}</div>}
              {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-7 text-rose-800">{error}</div>}
            </div>
            <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-100 bg-white p-3 sm:p-4">
              <label className="sr-only" htmlFor="oral-health-question">{isArabic ? "اكتب سؤالك" : "Your question"}</label>
              <input id="oral-health-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={1200} placeholder={isArabic ? "اكتب سؤالك هنا..." : "Type your question here..."} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              <button type="submit" disabled={!question.trim() || sending} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-black text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"><Send size={17}/><span className="hidden sm:inline">{isArabic ? "إرسال" : "Send"}</span></button>
            </form>
          </section>

          <aside className="space-y-5">
            <section className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2"><BookOpen size={19} className="text-teal-700"/><h2 className="font-black text-slate-900">{isArabic ? "ابدأ بسؤال" : "Start with a question"}</h2></div>
              <div className="mt-4 flex flex-col gap-2">
                {topics.map(topic => <button key={topic.label} type="button" disabled={sending} onClick={() => void sendQuestion(topic.query)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-start text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50">{topic.label}</button>)}
              </div>
            </section>
            <section className="rounded-[1.5rem] border border-amber-200 bg-amber-50 p-5">
              <h2 className="font-black text-amber-950">{isArabic ? "سلامتك أولاً" : "Your safety comes first"}</h2>
              <p className="mt-2 text-xs leading-7 text-amber-900">{isArabic ? "المساعد للتثقيف العام فقط، ولا يشخّص الحالات أو يصف العلاج. لا ترسل بيانات شخصية أو صوراً طبية. تورم الوجه مع صعوبة التنفس أو البلع حالة طارئة تستلزم الطوارئ فوراً." : "This assistant provides general education only. It does not diagnose or prescribe treatment. Do not send personal details or medical images. Facial swelling with difficulty breathing or swallowing is an emergency."}</p>
            </section>
            <Link to="/" className="block rounded-xl bg-teal-700 px-4 py-3 text-center text-sm font-black text-white transition hover:bg-teal-800">{isArabic ? "استكشف الأطباء والعيادات" : "Explore dentists and clinics"}</Link>
          </aside>
        </div>
        <p className="mx-auto mt-7 max-w-3xl text-center text-[11px] leading-6 text-slate-500">{isArabic ? "قد تكون إجابات الذكاء الاصطناعي غير دقيقة أو غير مكتملة. لا تؤخر زيارة طبيب الأسنان بسبب هذه المحادثة." : "AI answers may be inaccurate or incomplete. Do not delay seeing a dentist because of this conversation."}</p>
      </div>
    </main>
  );
}
