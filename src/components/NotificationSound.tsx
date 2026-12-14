import { useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

export default function NotificationSound() {
  const audioRef = useRef<AudioContext | null>(null);
  const playedIdsRef = useRef<Set<string>>(new Set());

  // Unlock Web Audio after the first real user interaction on mobile browsers.
  function unlockAudio() {
    if (typeof window === "undefined" || !window.AudioContext) return;
    try {
      if (!audioRef.current || audioRef.current.state === "closed") {
        audioRef.current = new window.AudioContext();
      }
      const context = audioRef.current;
      if (context.state === "suspended") {
        void context.resume().catch(() => undefined);
      }
    } catch {
      // The operating system's push-notification sound remains the background fallback.
    }
  }

  function playTone() {
    const context = audioRef.current;
    if (!context || context.state === "closed") return;
    if (context.state === "suspended") {
      // Some mobile browsers suspend audio when the tab returns from the background.
      // Retry after a successful resume; browser policy may still require a user gesture.
      void context.resume().then(() => {
        if (context.state === "running") playTone();
      }).catch(() => undefined);
      return;
    }
    if (context.state !== "running") return;

    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, context.currentTime);
      oscillator.frequency.setValueAtTime(1174, context.currentTime + 0.12);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.34);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.36);
    } catch {
      // Keep the app usable if audio output is unavailable.
    }
  }

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;
    let subscribedUser = "";

    const onFirstInteraction = () => unlockAudio();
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
        }, (payload) => {
          const incoming = payload.new as { id?: string; type?: string } | null;
          // Only support/help notifications should play the in-app sound.
          if (!String(incoming?.type || "").startsWith("support_ticket")) return;
          const notificationId = String(incoming?.id || "");
          if (notificationId && playedIdsRef.current.has(notificationId)) return;
          if (notificationId) {
            playedIdsRef.current.add(notificationId);
            if (playedIdsRef.current.size > 100) {
              const oldest = playedIdsRef.current.values().next().value;
              if (oldest) playedIdsRef.current.delete(oldest);
            }
          }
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
