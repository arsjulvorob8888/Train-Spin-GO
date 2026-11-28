import { useEffect, useState } from "react";
import { Shield, Swords, Crown, Lock, Map, Star, Compass, Zap } from "lucide-react";
const quests = [
 {id:"open",name:"Открывашка",subtitle:"BTN · 15 BB · Opening",desc:"Первое испытание. Освой стартовый диапазон на баттоне.",icon:Swords},
 {id:"corkscrew",name:"Штопор",subtitle:"SB · BTN Fold · 15 BB",desc:"Второе испытание. Малый блайнд после фолда баттона.",icon:Shield}
];
type MissionProgress = { hands?: number; correctCount?: number; streak?: number; bestStreak?: number };
type QuestProgress = { xp: number; hp: number; activeMission?: string; missions: Record<string, MissionProgress> };
const EMPTY_PROGRESS: QuestProgress = { xp: 0, hp: 100, missions: {} };
export function RpgWorld({ onStartMission }: { onStartMission: (id: "btn" | "sb_fold") => void }){
 const [selected,setSelected]=useState<string|null>(null);
 const [progress,setProgress]=useState<QuestProgress>(EMPTY_PROGRESS);
 useEffect(()=>{
  try {
   const saved=JSON.parse(localStorage.getItem("range-quest-v1") || "{}");
   setProgress({ xp: Math.max(0,Number(saved.xp)||0), hp: Math.max(0,Math.min(100,Number(saved.hp ?? 100)||0)), activeMission: saved.activeMission, missions: saved.missions && typeof saved.missions==="object" ? saved.missions : {} });
  } catch { setProgress(EMPTY_PROGRESS); }
 },[]);
 const xp=progress.xp;
 const level=Math.floor(xp/100)+1;
 const xpInLevel=xp%100;
 const active=quests.find(q=>q.id===selected);
 return <div className="space-y-5">
 <section className="relative overflow-hidden rounded-2xl border border-amber-900/50 bg-gradient-to-br from-[#171b20] via-[#20251f] to-[#101416] p-5 sm:p-8">
 <div className="absolute -right-8 -top-10 opacity-[0.08]"><Crown size={250}/></div>
 <div className="relative flex flex-wrap items-start justify-between gap-5"><div className="max-w-2xl">
 <p className="font-mono text-[10px] tracking-[.28em] text-amber-300/80">THE FORGOTTEN RANGES · CAMPAIGN I</p>
 <h2 className="mt-2 font-display text-3xl font-semibold text-amber-50 sm:text-4xl">RANGE QUEST</h2>
 <p className="mt-3 max-w-xl text-sm leading-6 text-stone-300">Мир, в котором каждый освоенный диапазон становится частью твоей силы. Изучай рейнджи, проходи испытания и открывай новые земли.</p>
 <div className="mt-5 flex flex-wrap gap-2"><span className="rounded-full border border-amber-700/40 bg-black/20 px-3 py-1.5 text-xs text-amber-200">Глава I · Пробуждение</span><span className="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-stone-300">2 миссии открыты</span></div></div>
 <div className="min-w-[190px] rounded-xl border border-amber-700/30 bg-black/25 p-4"><div className="flex items-center gap-2 text-amber-200"><Shield size={17}/><span className="text-sm font-semibold">Странник</span></div><p className="mt-3 font-mono text-xs text-stone-400">УРОВЕНЬ {level} · {level===1?"НОВИЧОК":"ИСКАТЕЛЬ"}</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-800"><div className="h-full bg-amber-400 transition-all" style={{width:`${xpInLevel}%`}}/></div><div className="mt-3 flex items-center justify-between text-[10px] text-stone-400"><span>ЗДОРОВЬЕ</span><span>{progress.hp}/100</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-800"><div className="h-full bg-rose-500 transition-all" style={{width:`${progress.hp}%`}}/></div><div className="mt-1 flex justify-between text-[10px] text-stone-500"><span>{xp} XP</span><span>{100-xpInLevel} XP до уровня {level+1}</span></div></div></div></section>
 <div className="flex items-center gap-2 text-xs font-semibold tracking-[.2em] text-amber-200/80"><Map size={15}/> КАРТА МИРА <span className="h-px flex-1 bg-amber-900/50"/></div>
 <section className="grid gap-3 md:grid-cols-2">{quests.map((q,i)=>{const Icon=q.icon;return <button key={q.id} onClick={()=>setSelected(q.id)} className={`group rounded-xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:border-amber-600/60 ${selected===q.id?"border-amber-500 bg-amber-950/30":"border-border bg-surface"}`}><div className="flex items-start justify-between"><div className="flex size-11 items-center justify-center rounded-lg border border-amber-700/30 bg-amber-950/40"><Icon className="text-amber-300" size={22}/></div><span className="font-mono text-[10px] tracking-wider text-emerald-400">ДОСТУПНО</span></div><h3 className="mt-4 text-xl font-semibold text-fg">{q.name}</h3><p className="mt-1 font-mono text-[10px] tracking-wider text-amber-200/70">{q.subtitle}</p><p className="mt-3 text-sm leading-5 text-muted">{q.desc}</p><div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted"><span>МИССИЯ {String(i+1).padStart(2,"0")}</span><span className="flex items-center gap-1 text-amber-300">Изучить <Compass size={13}/></span></div></button>})}
 <div className="flex min-h-40 items-center justify-center rounded-xl border border-dashed border-border bg-surface/40 p-5 text-center"><div><Lock className="mx-auto text-muted" size={22}/><p className="mt-2 text-sm font-medium text-muted">Следующие территории скрыты</p><p className="mt-1 text-xs text-muted">Побеждай рейнджи, чтобы открыть новые главы</p></div></div></section>
 {active&&<section className="rounded-xl border border-amber-800/40 bg-surface p-5"><div className="flex items-center gap-2 text-amber-300"><Star size={16}/><span className="font-mono text-[10px] tracking-widest">ЖУРНАЛ ПРИКЛЮЧЕНИЙ</span></div><h3 className="mt-2 text-2xl font-semibold">{active.name}</h3><p className="mt-2 text-sm leading-6 text-muted">{active.desc}</p><div className="mt-4 rounded-lg bg-surface-2 p-3 text-xs leading-5 text-muted"><Zap className="mr-1 inline size-3 text-amber-300"/> Испытание использует точный диапазон из базы тренажёра. Игровая логика не подменяет покерную стратегию.</div>
 <div className="mt-3 grid grid-cols-3 gap-2 text-center">
  <div className="rounded-lg bg-surface-2 p-2"><p className="font-mono text-lg font-semibold">{progress.missions[active.id==="open"?"btn":"sb_fold"]?.hands||0}</p><p className="text-[10px] text-muted">РУК</p></div>
  <div className="rounded-lg bg-surface-2 p-2"><p className="font-mono text-lg font-semibold">{progress.missions[active.id==="open"?"btn":"sb_fold"]?.correctCount||0}</p><p className="text-[10px] text-muted">ВЕРНО</p></div>
  <div className="rounded-lg bg-surface-2 p-2"><p className="font-mono text-lg font-semibold">{progress.missions[active.id==="open"?"btn":"sb_fold"]?.bestStreak||0}</p><p className="text-[10px] text-muted">ЛУЧШАЯ СЕРИЯ</p></div>
 </div>
 {(progress.missions[active.id==="open"?"btn":"sb_fold"]?.bestStreak||0)>=10&&<p className="mt-3 rounded-lg border border-amber-600/40 bg-amber-950/20 p-3 text-sm text-amber-200">⚔ Испытание хранителя разблокировано: серия из 10 точных решений!</p>}<div className="mt-4 flex flex-wrap gap-2"><button onClick={()=>onStartMission(active.id==="open"?"btn":"sb_fold")} className="rounded-md bg-amber-500 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-400">Начать миссию</button><button onClick={()=>setSelected(null)} className="rounded-md border border-border px-4 py-2 text-sm text-muted hover:text-fg">Закрыть</button></div></section>}</div>;
}