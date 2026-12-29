import { Link } from "react-router-dom";
import LegalPage,{contact} from "./LegalPage";

export default function Terms(){
  return <LegalPage title="Conditions d’utilisation">
    <h2>Votre espace</h2>
    <p>DeepFlow permet de gérer vos tâches, habitudes, objectifs, études, journal et séances de concentration. Vous pouvez explorer l’interface avec des données d’exemple sans ouvrir de compte.</p>
    <p>Le service est destiné aux personnes d’au moins 16 ans. Utilisez un seul compte par personne, une adresse e-mail accessible et un pseudonyme de votre choix. Gardez vos identifiants confidentiels et signalez tout accès suspect à <a href={"mailto:"+contact}>{contact}</a>.</p>
    <h2>Utilisation autorisée</h2>
    <p>Vous conservez les droits sur vos contenus. Vous devez disposer des autorisations nécessaires pour les importer. N’utilisez pas le service pour porter atteinte aux droits d’autrui, contourner les contrôles d’accès, revendre un accès ou perturber le service.</p>
    <h2>Assistant et services connectés</h2>
    <p>Gemini est une intelligence artificielle. Ses réponses peuvent être inexactes. Vérifiez notamment les dates et destinataires avant de confirmer une action. Les demandes d’IA sont limitées selon vos <Link to="/credits">crédits disponibles</Link>.</p>
    <p>Les services Google sont facultatifs. Vous pouvez retirer leur accès dans <Link to="/connections">Connexions</Link>. Retirer cet accès ne supprime pas les copies déjà transférées.</p>
    <h2>Accès et fermeture du compte</h2>
    <p>Vous pouvez exporter vos données et demander la fermeture de votre compte depuis les <Link to="/settings">paramètres</Link>. Si vous avez un abonnement, sa résiliation et l’effacement des données sont deux démarches distinctes.</p>
    <h2>Assistance et litiges</h2>
    <p>En cas de difficulté, contactez <a href={"mailto:"+contact}>{contact}</a>. Le droit français s’applique sous réserve des protections impératives dont vous bénéficiez. Les juridictions compétentes sont déterminées par les règles applicables. Aucune clause ne limite vos garanties légales.</p>
  </LegalPage>;
}
