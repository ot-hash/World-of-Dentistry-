import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, HeartPulse, Send, ShieldCheck, Sparkles, Stethoscope } from "lucide-react";

type Message = { role: "user" | "assistant"; text: string };

const topics = [
  { label: "طريقة تنظيف الأسنان", query: "كيف أنظف أسناني بطريقة صحيحة؟" },
  { label: "نزيف اللثة", query: "ما سبب نزيف اللثة عند التفريش؟" },
  { label: "رائحة الفم", query: "كيف أتعامل مع رائحة الفم؟" },
  { label: "أسنان الأطفال", query: "كيف أعتني بأسنان الأطفال؟" },
  { label: "الخيط والتنظيف بين الأسنان", query: "هل أحتاج إلى خيط الأسنان؟" },
  { label: "ألم الأسنان", query: "ماذا أفعل عند ألم الأسنان؟" },
];

function getGuidance(question: string): string {
  const q = question.toLocaleLowerCase("ar");
  if (/نزيف|دم.*لث|اللث.*دم/.test(q)) return "قد يحدث نزيف اللثة بسبب تراكم البلاك أو التهاب اللثة، وأحياناً بسبب التفريش العنيف. استخدم فرشاة ناعمة ونظّف بلطف مرتين يومياً، ولا تتوقف عن تنظيف المنطقة بسبب النزيف. إذا استمر النزيف أو صاحبه تورم أو ألم، احجز فحصاً لدى طبيب الأسنان. النزيف المتكرر يحتاج تقييماً ولا يمكن تحديد سببه من الرسالة وحدها.";
  if (/رائح|نفس/.test(q)) return "للتقليل من رائحة الفم: نظّف الأسنان واللسان مرتين يومياً، ونظّف ما بين الأسنان يومياً، واشرب الماء بانتظام. قد ترتبط الرائحة أيضاً باللثة أو التسوس أو جفاف الفم. إذا استمرت رغم العناية، راجع طبيب الأسنان لمعرفة السبب بدلاً من الاكتفاء بغسول الفم.";
  if (/طفل|أطفال|رضيع|لبن/.test(q)) return "ابدأ تنظيف أسنان الطفل منذ ظهور أول سن بفرشاة صغيرة وكمية مناسبة لعمره من معجون يحتوي على الفلورايد، مع إشراف ولي الأمر. قلّل تكرار المشروبات والأطعمة السكرية، ولا تترك الطفل ينام وزجاجة الحليب في فمه. يُفضّل ترتيب زيارة مبكرة لطبيب أسنان الأطفال لتحديد مواعيد المتابعة المناسبة.";
  if (/خيط|بين الأسنان|تنظيف.*مساف/.test(q)) return "تنظيف ما بين الأسنان مهم لأن الفرشاة لا تصل إلى كل الأسطح. استخدم خيط الأسنان أو فرشاة ما بين الأسنان مرة يومياً بلطف، دون دفعها بقوة داخل اللثة. يمكن لطبيب الأسنان أو أخصائي صحة الفم أن يريك الأداة والمقاس الأنسب.";
  if (/ألم|يوجع|وجع|حساسي/.test(q)) return "ألم الأسنان له أسباب متعددة مثل التسوس أو التهاب العصب أو مشكلة في اللثة، ولا يمكن تشخيصه عبر المحادثة. احجز تقييماً لدى طبيب الأسنان في أقرب وقت، وتجنب وضع الأسبرين أو مواد كيميائية مباشرة على السن. إذا ظهر تورم في الوجه أو حمى أو صعوبة في فتح الفم فاطلب تقييماً عاجلاً؛ وصعوبة التنفس أو البلع تستدعي الطوارئ فوراً.";
  if (/تفريش|فرش|معجون|نظف|تنظيف/.test(q)) return "نظّف أسنانك مرتين يومياً لمدة دقيقتين بفرشاة ناعمة ومعجون يحتوي على الفلورايد. مرّر الفرشاة بلطف على جميع الأسطح، بما فيها خط اللثة، ولا تضغط بقوة. ابصق المعجون بعد التفريش ولا تتمضمض بالماء مباشرة حتى يبقى الفلورايد على الأسنان. غيّر الفرشاة عندما تتلف شعيراتها.";
  if (/تبييض|بياض/.test(q)) return "تختلف طرق التبييض وملاءمتها حسب حالة الأسنان واللثة وسبب تغير اللون. لا تستخدم الليمون أو الفحم أو خلطات منزلية كاشطة؛ فقد تضر طبقة المينا واللثة. استشر طبيب الأسنان قبل أي منتج تبييض، خصوصاً عند وجود حساسية أو حشوات أو تيجان.";
  if (/تقويم/.test(q)) return "اختيار التقويم يعتمد على فحص الأسنان والفكين وصور الأشعة عند الحاجة. حافظ أثناء التقويم على تنظيف دقيق حول الحاصرات وبين الأسنان، واتبع مواعيد المتابعة وتعليمات طبيب التقويم. لا تحاول تعديل السلك أو الجهاز بنفسك.";
  return "أستطيع مساعدتك بمعلومات عامة عن تنظيف الأسنان واللثة، رائحة الفم، أسنان الأطفال، الخيط، التسوس والتقويم. اكتب سؤالك بكلمات بسيطة أو اختر أحد الموضوعات. إذا كان لديك ألم أو تورم أو نزيف مستمر، فالأفضل تقييم الحالة لدى طبيب أسنان؛ فهذه الأداة لا تشخّص الأمراض ولا تستبدل الفحص السريري.";
}

export default function OralHealthAssistant() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", text: "مرحباً بك في رفيقك لصحة أسنانك 🦷\nاسألني عن العناية اليومية بالفم والأسنان، وسأقدم لك إرشادات توعوية عامة بلغة بسيطة." },
  ]);

  const sendQuestion = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    setMessages(current => [...current, { role: "user", text: clean }, { role: "assistant", text: getGuidance(clean) }]);
    setQuestion("");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    sendQuestion(question);
  };

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-6 text-slate-800 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-teal-800 hover:text-teal-950"><ArrowRight size={18}/> العودة إلى Dental World</Link>
        <section className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#073b42] via-[#0f5960] to-[#087e82] p-6 text-white shadow-xl sm:p-10">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-teal-50"><Sparkles size={15}/> Dental World · التوعية الصحية</span>
              <h1 className="mt-4 text-3xl font-black leading-tight sm:text-4xl">رفيقك لصحة أسنانك</h1>
              <p className="mt-3 text-sm leading-8 text-teal-50 sm:text-base">إرشادات مبسطة للعناية بالفم والأسنان، تساعدك على بناء عادات صحية ومعرفة متى تحتاج إلى زيارة الطبيب.</p>
            </div>
            <div className="flex h-24 w-24 shrink-0 items-center justify-center self-center rounded-[1.8rem] border border-white/20 bg-white/10 text-6xl shadow-inner sm:h-32 sm:w-32">🦷</div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3 text-xs font-bold text-teal-50">
            <span className="inline-flex items-center gap-2"><ShieldCheck size={15}/> معلومات توعوية</span>
            <span className="inline-flex items-center gap-2"><HeartPulse size={15}/> عناية يومية</span>
            <span className="inline-flex items-center gap-2"><Stethoscope size={15}/> لا يغني عن الطبيب</span>
          </div>
        </section>

        <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
          <section className="overflow-hidden rounded-[1.7rem] border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-black text-slate-900">اسأل عن صحة الفم والأسنان</h2>
              <p className="mt-1 text-xs leading-6 text-slate-500">اختر سؤالاً مقترحاً أو اكتب سؤالك بنفسك.</p>
            </div>
            <div className="flex min-h-[310px] flex-col gap-4 p-4 sm:p-6" aria-live="polite">
              {messages.map((message, index) => (
                <div key={index} className={message.role === "user" ? "mr-auto max-w-[88%] rounded-2xl rounded-bl-md bg-teal-700 px-4 py-3 text-sm leading-7 text-white" : "ml-auto max-w-[94%] rounded-2xl rounded-br-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-8 text-slate-700"}>
                  {message.text.split("\n").map((line, lineIndex) => <p key={lineIndex}>{line}</p>)}
                </div>
              ))}
            </div>
            <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-100 bg-white p-3 sm:p-4">
              <label className="sr-only" htmlFor="oral-health-question">اكتب سؤالك</label>
              <input id="oral-health-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={500} placeholder="مثلاً: كيف أحافظ على صحة اللثة؟" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              <button type="submit" disabled={!question.trim()} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-black text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"><Send size={17}/><span className="hidden sm:inline">إرسال</span></button>
            </form>
          </section>

          <aside className="space-y-5">
            <section className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2"><BookOpen size={19} className="text-teal-700"/><h2 className="font-black text-slate-900">موضوعات شائعة</h2></div>
              <div className="mt-4 flex flex-col gap-2">
                {topics.map(topic => <button key={topic.label} type="button" onClick={() => sendQuestion(topic.query)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-right text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800">{topic.label}</button>)}
              </div>
            </section>
            <section className="rounded-[1.5rem] border border-amber-200 bg-amber-50 p-5">
              <h2 className="font-black text-amber-950">تنبيه صحي مهم</h2>
              <p className="mt-2 text-xs leading-7 text-amber-900">هذه نسخة توعوية أولية وليست طبيباً أو خدمة تشخيص. لا تدخل بياناتك الشخصية أو صوراً طبية. تورم الوجه مع صعوبة التنفس أو البلع حالة طارئة وتحتاج إلى الإسعاف فوراً.</p>
            </section>
            <Link to="/" className="block rounded-xl bg-teal-700 px-4 py-3 text-center text-sm font-black text-white transition hover:bg-teal-800">استكشف الأطباء والعيادات</Link>
          </aside>
        </div>
        <p className="mx-auto mt-7 max-w-3xl text-center text-[11px] leading-6 text-slate-500">المحتوى للتثقيف العام ولا يُعد تشخيصاً أو خطة علاج شخصية. عند وجود أعراض أو قلق بشأن صحة الفم، راجع طبيب أسنان مؤهلاً.</p>
      </div>
    </main>
  );
}
