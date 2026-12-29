import { motion, useReducedMotion } from "framer-motion";
import { useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, Settings2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { accountGroup, homeItem, navigationGroups } from "./navigation";

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className={cn("brand-mark", small && "h-7 w-7")} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span className="brand-word text-[21px] font-semibold tracking-tight" translate="no">
        deepflow
      </span>
    </span>
  );
}

export default function Sidebar({ preview, admin, userId }: { preview: boolean; admin: boolean; userId?: string }) {
  const reduced = useReducedMotion();
  const { pathname } = useLocation();
  const home = preview ? "/preview" : homeItem.path;
  const key = "deepflow.navigation." + (userId || "preview");
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(saved) ? saved.filter(x => typeof x === "string") : [];
    } catch { return []; }
  });
  const pointer = useRef<{id:number; y:number; moving:boolean} | null>(null);
  const swallowClick = useRef(false);
  const [edge, setEdge] = useState(0);
  const [drag, setDrag] = useState("");
  const endDrag = () => {
    pointer.current = null;
    setDrag(""); setOver(""); setEdge(0);
  };
  const targetAt = (x:number,y:number) =>
    document.elementFromPoint(x,y)?.closest<HTMLElement>("[data-move-path]")?.dataset.movePath;
  const [over, setOver] = useState("");
  const [notice, setNotice] = useState("");
  const links = navigationGroups.flatMap(group => group.items);
  if (admin) links.splice(1,0,{ path: "/admin", label: "Admin", icon: ShieldCheck });
  const rank = (path: string) => order.includes(path) ? order.indexOf(path) : order.length;
  links.sort((a,b) => rank(a.path) - rank(b.path));
  const move = (path: string, index: number) => {
    const from = links.findIndex(item => item.path === path);
    if (from < 0 || index < 0 || index >= links.length || index === from) return;
    const paths = links.map(item => item.path);
    paths.splice(from,1);
    paths.splice(index,0,path);
    setOrder(paths);
    setNotice(links[from].label + " en position " + (index + 1));
    try { localStorage.setItem(key,JSON.stringify(paths)); }
    catch { setNotice("Ordre modifié pour cette session seulement."); }
  };
  const renderLinks = (items: typeof accountGroup.items) =>
    items.map(({ path, label, icon: Icon }, index) => (
      <NavLink
        key={path}
        to={path === homeItem.path ? home : path}
        end
        draggable={false}
        data-move-path={items === links ? path : undefined}
        data-moving={drag === path}
        style={drag === path && edge ? {transform:"translateY("+edge+"px)"}:undefined}
        onPointerDown={e=>{
          swallowClick.current=false;
          if(items !== links || e.button !== 0 || !e.isPrimary || e.pointerType === "touch") return;
          pointer.current={id:e.pointerId,y:e.clientY,moving:false};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e=>{
          const press=pointer.current;
          if(!press || press.id!==e.pointerId) return;
          if(!press.moving && Math.abs(e.clientY-press.y)<5) return;
          press.moving=true;
          setDrag(path);
          const nav=e.currentTarget.closest("nav");
          if(nav && e.clientY<45) nav.scrollTop-=14;
          if(nav && e.clientY>window.innerHeight-45) nav.scrollTop+=14;
          if(nav && !reduced) {
            const bounds=nav.getBoundingClientRect();
            const distance=Math.min(0,e.clientY-bounds.top)+Math.max(0,e.clientY-bounds.bottom);
            setEdge(10*Math.tanh(distance/65));
          }
          setOver(targetAt(e.clientX,e.clientY)||"");
        }}
        onPointerUp={e=>{
          const press=pointer.current;
          if(!press || press.id!==e.pointerId) return;
          if(press.moving || Math.abs(e.clientY-press.y)>=5){
            const destination=targetAt(e.clientX,e.clientY);
            swallowClick.current=true;
            move(path,links.findIndex(link=>link.path===destination));
          }
          endDrag();
        }}
        onLostPointerCapture={endDrag}
        onPointerCancel={endDrag}
        onClick={e=>{
          if(swallowClick.current && e.detail>0) e.preventDefault();
          swallowClick.current=false;
        }}
        onKeyDown={e => {
          if(items !== links || !e.altKey || !["ArrowUp","ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          move(path,index + (e.key === "ArrowUp" ? -1 : 1));
        }}
        data-drop={over === path}
        title={items === links ? label + " · Glisser ou Alt + ↑ / ↓" : label}
        className={({ isActive }) => cn("sidebar-link", isActive && "sidebar-link-active")}
      >
        {(pathname === path || (preview && path === homeItem.path)) && <motion.span aria-hidden className="rail-selection" layoutId={reduced?undefined:"active-page"} transition={{type:"tween",duration:reduced?0:0.22,ease:"easeInOut"}}/>}
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        <span className="sidebar-link-label">{label}</span>
      </NavLink>
    ));

  return (
    <aside className="deepflow-sidebar flex flex-col">
      <Link to={home} className="sidebar-brand px-5" aria-label="DeepFlow, accueil">
        <Brand />
      </Link>
      <nav aria-label="Navigation principale" className="min-h-0 flex-1 overflow-y-auto px-3 pb-5">
        <span className="sr-only" aria-live="polite">{notice}</span>
        {renderLinks(links)}
        <details className="workspace-account" open={accountGroup.items.some(({ path }) => path === pathname) || undefined}>
          <summary className="sidebar-link" title={accountGroup.label}>
            <Settings2 size={18} aria-hidden="true" />
            <span className="sidebar-link-label">{accountGroup.label}</span>
            <ChevronDown className="workspace-account-chevron ml-auto" size={14} aria-hidden="true" />
          </summary>
          {renderLinks(accountGroup.items)}
        </details>
      </nav>
    </aside>
  );
}
