import { Link } from "react-router-dom";
import LegalPage, {contact,eraseLink} from "./LegalPage";

export default function Privacy(){
  return <LegalPage title="Confidentialité">
    <p>Pour toute question sur vos données, contactez le responsable de DeepFlow à <a href={"mailto:"+contact}>{contact}</a>. Ne communiquez jamais votre mot de passe ni un code de connexion.</p>
    <h2>Ce qui est nécessaire au service</h2>
    <p>Pour exécuter le service demandé, nous utilisons votre adresse e-mail, vos informations d’authentification et, si vous le souhaitez, un pseudonyme. Selon vos usages, nous enregistrons vos tâches, habitudes, objectifs, sessions de concentration, journal, réflexions, informations de profil, cours, notes et échéances. Vous choisissez les rubriques que vous renseignez.</p>
    <p>Pour assurer le fonctionnement et la sécurité du service, nos prestataires peuvent traiter des données techniques, dont l’adresse IP, les dates de connexion et les erreurs. La prévention des abus relève de notre intérêt légitime. Les compteurs de crédits permettent d’appliquer les limites de votre formule.</p>
    <h2>Google et intelligence artificielle</h2>
    <p>La connexion à Google Agenda et Tasks est facultative. Selon les autorisations accordées, l’application peut lire vos calendriers et listes, modifier des événements et transférer des tâches. Vous pouvez retirer cet accès dans <Link to="/connections">Connexions</Link>. Les copies déjà importées ou envoyées restent à gérer dans chaque service.</p>
    <p>Quand vous utilisez l’assistant, votre demande est transmise à Gemini de Google, directement ou via la passerelle Lovable selon la configuration. Dans le chat, une partie de l’historique accompagne la demande. Sur l’accueil, l’ajout de contexte est facultatif. Le partage du journal dans le chat demande un choix distinct. Ces données peuvent permettre de vous identifier. Évitez les informations sensibles ou concernant d’autres personnes.</p>
    <p>Vous pouvez désactiver les options de partage avant votre prochaine demande. Retirer un accord n’annule pas les traitements déjà effectués. Les suggestions de l’accueil ne sont enregistrées dans vos outils qu’après votre validation.</p>
    <h2>Prestataires et transferts</h2>
    <p>Vercel héberge le site. Supabase gère les comptes, le stockage et les traitements serveur. La base principale se trouve au Royaume-Uni. Certains prestataires peuvent intervenir depuis d’autres pays, notamment les États-Unis. Vous pouvez demander des précisions sur les garanties applicables à ces transferts à notre adresse de contact.</p>
    <p>DeepFlow est actuellement gratuit. L’inscription ne demande aucune donnée bancaire.</p>
    <h2>Conservation et contrôle</h2>
    <p>Les contenus de votre espace sont conservés pour permettre leur consultation tant que vous les gardez dans votre compte. Archiver un élément ne le supprime pas. La suppression d’un contenu actif et son retrait des sauvegardes peuvent intervenir à des dates différentes. Pour le stockage sur votre appareil, consultez la <Link to="/legal/cookies">politique cookies</Link>.</p>
    <p>Vous pouvez demander l’accès, la rectification, l’effacement, la limitation du traitement ou la portabilité de vos données, et vous opposer aux traitements fondés sur l’intérêt légitime. Vous pouvez également retirer un consentement pour l’avenir et adresser une réclamation à la <a href="https://www.cnil.fr/fr/plaintes">CNIL</a>.</p>
    <p>Exportez vos données principales dans les <Link to="/settings">paramètres</Link> et vos données étudiantes dans <Link to="/student">Études</Link>. Pour une suppression, <a href={eraseLink}>préparez un e-mail d’effacement</a> puis envoyez-le depuis l’adresse de votre compte. Si votre messagerie ne s’ouvre pas, écrivez à {contact}.</p>
  </LegalPage>;
}
