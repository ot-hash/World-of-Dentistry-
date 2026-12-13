import { useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

export default function NotificationSound() {
  const audioRef = useRef<AudioContext | null>(null);
  const unlockedRef = useRef(false);

  // Mobile browsers allow Web Audio after a real user gesture.
  // Unlock silently on the user's first interaction; no visible sound button is needed.
  function unlockAudio() {
    if (typeof window === "undefined") return;
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    try {
      if (!audioRef.current || audioRef.current.state === "closed") {
        audioRef.current = new AudioContextClass();
      }
      // Retry resume on every genuine interaction until the browser unlocks audio.
      if (audioRef.current.state === "suspended") {
        void audioRef.current.resume().then(() => {
          unlockedRef.current = audioRef.current?.state === "running";
        }).catch(() => undefined);
      } else {
        unlockedRef.current = audioRef.current.state === "running";
      }
    } catch {
      // Audio is optional; push notifications remain available.
    }
  }

  function playTone() {
    const ctx = audioRef.current;
    if (!ctx || !unlockedRef.current || ctx.state !== "running") return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      oscillator.frequency.setValueAtTime(1174, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.34);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.36);
    } catch {
      // Audio is optional; notification delivery remains available visually.
    }
  }

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;
    let subscribedUser = "";

    const onFirstInteraction = () => unlockAudio();
    // Capture common real-user gestures so mobile browsers can resume Web Audio.
    document.addEventListener("pointerdown", onFirstInteraction, { capture: true, passive: true });
    document.addEventListener("touchend", onFirstInteraction, { capture: true, passive: true });
    document.addEventListener("keydown", onFirstInteraction, { capture: true });

    const connect = (userId: string | null) => {
      if (!active || subscribedUser === (userId || "")) return;
      subscribedUser = userId || "";
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
      if (!userId) return;

      channel = supabase.channel("dw-sound-" + userId)
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: "user_id=eq." + userId,
        }, () => {
          if (document.visibilityState === "visible") playTone();
        })
        .subscribe();
    };

    void supabase.auth.getSession().then(({ data }) => connect(data.session?.user.id || null));
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      connect(session?.user.id || null);
    });

    return () => {
      active = false;
      document.removeEventListener("pointerdown", onFirstInteraction, true);
      document.removeEventListener("touchend", onFirstInteraction, true);
      document.removeEventListener("keydown", onFirstInteraction, true);
      authListener.subscription.unsubscribe();
      if (channel) void supabase.removeChannel(channel);
      if (audioRef.current) {
        void audioRef.current.close();
        audioRef.current = null;
      }
    };
  }, []);

  return null;
}
