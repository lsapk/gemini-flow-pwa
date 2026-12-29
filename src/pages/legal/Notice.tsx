import LegalPage, {contact} from "./LegalPage";

export default function Notice() {
  return <LegalPage title="Mentions légales">
    <h2>DeepFlow</h2>
    <p>Pour signaler un problème, poser une question sur le service ou exercer vos droits, écrivez à <a href={"mailto:"+contact}>{contact}</a>.</p>
    <h2>Hébergement du site</h2>
    <p>Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis. <a href="https://vercel.com/legal/privacy-notice">Coordonnées de Vercel</a>.</p>
    <p>Supabase fournit la base de données, l’authentification et des fonctions serveur. Le projet de base de données est situé à Londres, au Royaume-Uni.</p>
    <h2>Contenus et logiciels</h2>
    <p>Vous conservez vos droits sur les contenus que vous créez. Les bibliothèques, icônes et autres éléments tiers conservent leurs licences respectives. Le paysage d’aurore boréale a été généré avec une IA pour DeepFlow.</p>
  </LegalPage>;
}
