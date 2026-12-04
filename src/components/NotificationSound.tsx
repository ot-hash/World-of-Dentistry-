import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { supabase } from "../lib/supabase";

export default function NotificationSound() {
  const [enabled,setEnabled] = useState(() => {
    try { return localStorage.getItem("dw-notification-sound") === "on"; } catch { return false; }
  });
  const audioRef = useRef<AudioContext | null>(null);

  function ensureAudio() {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext;
    if (!Ctx) return null;
    if (!audioRef.current) audioRef.current = new Ctx();
    if (audioRef.current.state === "suspended") void audioRef.current.resume();
    return audioRef.current;
  }

  function playTone() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880,ctx.currentTime);
      oscillator.frequency.setValueAtTime(1174,ctx.currentTime+0.12);
      gain.gain.setValueAtTime(0.0001,ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.16,ctx.currentTime+0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.34);
      oscillator.connect(gain); gain.connect(ctx.destination);
      oscillator.start(); oscillator.stop(ctx.currentTime+0.36);
    } catch { /* Audio is optional; notification delivery remains available visually. */ }
  }

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;
    let subscribedUser = "";
    const connect = (userId: string | null) => {
      if (!active || subscribedUser === (userId || "")) return;
      subscribedUser = userId || "";
      if (channel) { void supabase.removeChannel(channel); channel = null; }
      if (!userId) return;
      channel = supabase.channel("dw-sound-" + userId)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: "user_id=eq." + userId }, () => {
          try { if (localStorage.getItem("dw-notification-sound") === "on") playTone(); } catch { /* no-op */ }
        })
        .subscribe();
    };
    void supabase.auth.getSession().then(({ data }) => connect(data.session?.user.id || null));
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      connect(session?.user.id || null);
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      if (channel) void supabase.removeChannel(channel);
      if (audioRef.current) { void audioRef.current.close(); audioRef.current = null; }
    };
  }, []);

  function toggle() {
    const next = !enabled;
    setEnabled(next);
    try { localStorage.setItem("dw-notification-sound",next?"on":"off"); } catch { /* no-op */ }
    if (next) playTone();
  }

  return <button type="button" onClick={toggle} aria-label={enabled?"كتم صوت الإشعارات":"تفعيل صوت الإشعارات"} title={enabled?"صوت الإشعارات يعمل":"تفعيل صوت الإشعارات"}
    className="fixed bottom-4 left-4 z-[80] inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-2 text-xs font-extrabold text-slate-700 shadow-lg backdrop-blur hover:border-teal-300">
    {enabled?<Volume2 size={17} className="text-teal-700"/>:<VolumeX size={17} className="text-slate-500"/>}
    {enabled?"الصوت يعمل":"تفعيل الصوت"}
  </button>;
}
