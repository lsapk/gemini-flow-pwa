import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export const contact = "deepflow.ia@gmail.com";
export const eraseLink = "mailto:" + contact + "?subject=" + encodeURIComponent("DeepFlow — demande d’effacement") +
  "&body=" + encodeURIComponent("Bonjour,\nJe demande la fermeture de mon compte DeepFlow et l’effacement des données qui lui sont associées. Merci de confirmer la prise en charge et de préciser les éventuelles données conservées et leur durée.");
const pages = [
  ["notice", "Mentions légales"], ["privacy", "Confidentialité"],
  ["cookies", "Cookies"], ["terms", "CGU"],
];

export function LegalLinks() {
  return <nav className="legal-links" aria-label="Informations légales">
    {pages.map(([slug,label]) => <NavLink key={slug} to={"/legal/"+slug}>{label}</NavLink>)}
  </nav>;
}

export default function LegalPage({title,children}:{title:string;children:ReactNode}) {
  const {user}=useAuth();
  return <div className="reading-scene min-h-dvh px-4 py-6 sm:py-12">
    <main className="legal-paper panel mx-auto max-w-3xl">
      <Link to={user?"/settings":"/"} className="inline-flex items-center gap-2 text-sm"><ArrowLeft size={16}/> {user?"Paramètres":"Accueil"}</Link>
      <h1>{title}</h1>
      <LegalLinks/>
      <div className="legal-body">{children}</div>
      <footer>Mis à jour le 29 décembre 2026 · <a href={"mailto:"+contact}>{contact}</a></footer>
    </main>
  </div>;
}
