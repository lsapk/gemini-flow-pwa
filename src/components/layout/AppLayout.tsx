import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";
import { useTheme } from "next-themes";
import { Moon, Sun, Plus, WifiOff } from "lucide-react";
import Sidebar, { Brand } from "./Sidebar";
import MobileDock from "./MobileDock";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { workspaceTitles } from "./navigation";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const [online, setOnline] = useState(navigator.onLine);
  const { user } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);
  const preview = pathname === "/preview";
  const showTaskShortcut = !preview && pathname !== "/dashboard" && pathname !== "/tasks";
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (navigationType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navigationType]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const admin = useQuery({
    queryKey: ["admin-verification", user?.id],
    enabled: Boolean(user),
    staleTime: 60000,
    retry: 1,
    queryFn: async () => {
      const {data,error} = await supabase.functions.invoke("verify-admin", {body:{action:"verify"}});
      if(error) throw error;
      return data?.isAdmin === true;
    },
  });
  const name =
    user?.user_metadata?.display_name ||
    user?.email?.split("@")[0] ||
    "Visiteur";
  return (
    <div className="app-shell min-h-dvh" data-area={pathname.slice(1)}>
      <img className="flow-wallpaper" alt="" src="/images/aurora.png" />
      <a className="skip-link" href="#main-content">
        Aller au contenu
      </a>
      <div className="workspace-rail fixed inset-y-0 left-0 z-30 hidden md:block">
        <Sidebar key={user?.id} preview={preview} userId={user?.id} admin={admin.data === true} />
      </div>
      <div className="workspace-column min-w-0">
        <header className="workspace-header flex items-center justify-between gap-2 px-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={preview ? "/preview" : "/dashboard"}
              className="flow-home"
              aria-label="DeepFlow, accueil"
            >
              <Brand small />
            </Link>
            <span className="hidden truncate text-sm font-medium text-muted-foreground md:block">
              {workspaceTitles[pathname] || "Mon espace"}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {showTaskShortcut && (
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link to="/tasks?new=1" aria-label="Nouvelle tâche" title="Nouvelle tâche">
                  <Plus size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">Nouvelle tâche</span>
                </Link>
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                resolvedTheme === "dark"
                  ? "Activer le thème clair"
                  : "Activer le thème sombre"
              }
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
            >
              <span className="theme-icon">
                <AnimatePresence initial={false}>
                  <motion.span key={resolvedTheme}
                    initial={reduced?false:{opacity:0,filter:"blur(2px)"}}
                    animate={{opacity:1,filter:"blur(0px)"}}
                    exit={{opacity:0,filter:reduced?"none":"blur(2px)",transition:{duration:reduced?0:0.16}}}
                    transition={{type:"tween",duration:reduced?0:0.2,ease:"easeOut"}}>
                    {resolvedTheme === "dark" ? <Sun size={17}/> : <Moon size={17}/>}
                  </motion.span>
                </AnimatePresence>
              </span>
            </Button>
            {!preview && user ? (
              <Link
                to="/settings"
                className="flex min-h-11 items-center gap-2 rounded-full p-1"
                aria-label="Paramètres du compte"
              >
                <span className="avatar-dot">
                  {String(name).slice(0, 1).toLocaleUpperCase("fr")}
                </span>
                <span className="hidden max-w-32 truncate text-xs font-medium lg:block">
                  {name}
                </span>
              </Link>
            ) : preview ? (
              <Button asChild size="sm" variant="outline">
                <Link to={user ? "/dashboard" : "/login"}>{user ? "Mon espace" : "Se connecter"}</Link>
              </Button>
            ) : null}
          </div>
        </header>
        {!online && (
          <div role="status" className="offline-banner">
            <WifiOff size={16} className="shrink-0" aria-hidden="true" />
            Vous êtes hors ligne. Les modifications et connexions nécessitent
            Internet.
          </div>
        )}
        <main
          id="main-content"
          tabIndex={-1}
          className="workspace-content mx-auto w-full max-w-[1320px] p-4 sm:p-7 xl:px-10"
        >
          {children}
        </main>
      </div>
      <MobileDock preview={preview} admin={admin.data === true} />
    </div>
  );
}
