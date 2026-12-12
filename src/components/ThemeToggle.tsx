import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  const [dark,setDark]=useState(false);
  useEffect(()=>{
    const saved=localStorage.getItem("dental-world-theme");
    const initial=saved==="dark";
    setDark(initial);
    document.documentElement.dataset.theme=initial?"dark":"light";
  },[]);
  function toggle(){
    const next=!dark;
    setDark(next);
    document.documentElement.dataset.theme=next?"dark":"light";
    localStorage.setItem("dental-world-theme",next?"dark":"light");
  }
  return <button type="button" onClick={toggle} aria-label={dark?"تفعيل الوضع الفاتح":"تفعيل الوضع الليلي"} title={dark?"الوضع الفاتح":"الوضع الليلي"} className="fixed left-5 top-1/2 z-[100] flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-2xl border border-teal-200 bg-white text-teal-800 shadow-xl transition hover:-translate-y-1 dark-theme-button">{dark?<Sun size={21}/>:<Moon size={21}/>}</button>;
}
