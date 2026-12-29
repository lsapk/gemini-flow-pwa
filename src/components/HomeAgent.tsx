import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Plus, Check, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createGoogleEvent, getGoogleStatus } from "@/services/google";
import { validatePlan } from "../../supabase/functions/home-planner/plan";

type Item = ReturnType<typeof validatePlan>["actions"][number] & {
  id:string; selected:boolean; done:boolean;
};
type Plan = { summary:string; actions: Item[] };
const labels:Record<string,string> = {task:"Tâche",goal:"Objectif",habit:"Habitude",event:"Agenda Google · journée entière",focus:"Concentration"};
const paths:Record<string,string> = {task:"/tasks",habit:"/habits",goal:"/goals",event:"/calendar",focus:"/focus"};

export default function HomeAgent({userId,day}:{userId:string;day:string}) {
  const client=useQueryClient();
  const key=["home-plan",userId];
  const {data:plan}=useQuery<Plan|null>({queryKey:key,queryFn:async()=>null,enabled:false,gcTime:30*60*1000});
  const save=(value:Plan|null)=>client.setQueryData(key,value);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [personal,setPersonal]=useState(false);
  const google=useQuery({queryKey:["google-status",userId],queryFn:getGoogleStatus,retry:false});
  const hasGoogle=google.data?.connected && !google.data.needsReconnect && google.data.canEditCalendar;
  const pending=plan?.actions.filter(a=>!a.done && a.selected && a.type!=="focus") ?? [];
  async function ask(e:FormEvent) {
    e.preventDefault();
    if(busy || !message.trim()) return;
    setBusy("ask"); setError("");
    try {
      const result=await supabase.functions.invoke("home-planner",{body:{message:message.trim(),day,personalize:personal}});
      if(result.error) {
        const status=result.error.context?.status;
        setError(status===429 ? "Crédits IA épuisés. Consulte tes crédits dans Compte." :
          status===401 ? "Ta session a expiré. Reconnecte-toi." :
          "Gemini ne répond pas. Réessaie ou utilise le bouton + pour ajouter une tâche.");
        return;
      }
      const parsed=validatePlan(result.data);
      save({summary:parsed.summary, actions:parsed.actions.map(a=>({...a,id:crypto.randomUUID(),selected:a.type!=="event",done:false}))});
      setMessage("");
    } catch {setError("Réponse inexploitable. Essaie une demande plus précise.");}
    finally {setPersonal(false);setBusy("");void client.invalidateQueries({queryKey:["ai-usage",userId]});}
  }
  async function apply() {
    if(!plan || busy || !pending.length) return;
    setBusy("save");setError("");
    let next=plan;
    try {
      for(const item of pending) {
        const base={id:item.id,user_id:userId,title:item.title,description:item.details||null};
        if(item.type==="event") {
          if(!item.date || !hasGoogle) throw new Error();
          const tomorrow=new Date(Date.parse(item.date)+86400000).toISOString().slice(0,10);
          await createGoogleEvent("primary",{summary:item.title,description:item.details,start:{date:item.date},end:{date:tomorrow}},item.id.replace(/-/g,""));
        } else {
          const result=item.type==="habit"
            ? await supabase.from("habits").insert({...base,frequency:item.frequency,target:1})
            : item.type==="goal"
              ? await supabase.from("goals").insert({...base,target_date:item.date})
              : await supabase.from("tasks").insert({...base,due_date:item.date,priority:"medium"});
          if(result.error) throw result.error;
        }
        next={...next,actions:next.actions.map(a=>a.id===item.id?{...a,done:true}:a)};
        save(next);
      }
    } catch {setError("Enregistrement interrompu. Les éléments marqués ✓ sont enregistrés. Vérifie les autres avant de réessayer.");}
    finally {
      await Promise.all(["overview","tasks","habits","goals","google-events","google-status","task-goal-options"].map(k=>client.invalidateQueries({queryKey:[k]})));
      setBusy("");
    }
  }
  return <div className="agent">
    <form className="ice capture" onSubmit={ask}>
      <span className="gemini-mark"><Sparkles size={18} aria-hidden /> Gemini <b>IA</b></span>
      <input aria-label="Demander à Gemini" placeholder="Que veux-tu organiser ?" value={message} maxLength={2500} onChange={e=>setMessage(e.target.value)} disabled={!!busy}/>
      <Link to="/tasks?new=1" aria-label="Nouvelle tâche" title="Créer une tâche sans IA"><Plus size={19}/></Link>
      <button disabled={!!busy || !message.trim()}>{busy==="ask"?"Réflexion…":"Envoyer"}</button>
    </form>
    <div className="agent-options">
      <details className="agent-sharing">
        <summary>{personal ? "Contexte activé pour cet envoi" : "Personnaliser la réponse"}</summary>
        <label><input type="checkbox" checked={personal} disabled={!!busy} onChange={e=>setPersonal(e.target.checked)}/>
          Joindre à cette demande jusqu’à 30 éléments par catégorie (tâches, objectifs, habitudes, sessions Focus).</label>
        <p>Ton message est envoyé à Gemini. Les options de contexte excluent le journal. <Link to="/legal/privacy">Confidentialité</Link></p>
      </details>
      <Link to="/connections">{google.data?.needsReconnect?"Reconnecter Google":google.isError?"Vérifier Google":"Agenda et Tasks"}</Link>
    </div>
    {error && <p role="alert" className="ice agent-error">{error}</p>}
    {plan && <section className="ice proposal" aria-label="Plan Gemini">
      <button className="agent-close" disabled={!!busy} aria-label="Fermer le plan" onClick={()=>{save(null);setError("");}}><X size={18}/></button>
      <h2>Gemini · {plan.actions.length?"Plan proposé":"Réponse"}</h2>
      <p>{plan.summary}</p>
      {plan.actions.map(item=><div className="agent-item" key={item.id} data-complete={item.done}>
        {item.done?<Check size={18} aria-label="Enregistré"/>:item.type!=="focus" &&
          <input aria-label={"Sélectionner "+item.title} type="checkbox" disabled={!!busy || (item.type==="event"&&!hasGoogle)}
            checked={item.selected} onChange={()=>save({...plan,actions:plan.actions.map(a=>a.id===item.id?{...a,selected:!a.selected}:a)})}/>}
        <div><small>{labels[item.type]} · {item.type==="habit"?(item.frequency==="daily"?"Chaque jour":"Chaque semaine"):item.date && new Date(item.date).toLocaleDateString("fr-FR",{timeZone:"Europe/Paris"})}</small>
        <div>{item.title}</div>{item.details && <small>{item.details}</small>}</div>
        {item.type==="event"&&!hasGoogle && <Link to="/connections">Connecter Google</Link>}
        {(item.done || item.type==="focus")&&<Link to={paths[item.type]} state={{taskTitle:item.title}}>{item.done?"Voir":"Démarrer"}</Link>}
      </div>)}
      {!!pending.length && <button className="mint" disabled={!!busy} onClick={apply}>{busy==="save"?"Enregistrement…":"Confirmer la sélection ("+pending.length+")"}</button>}
    </section>}
  </div>;
}
