import LegalPage from "./LegalPage";
export default function Cookies(){
  return <LegalPage title="Cookies et stockage local">
    <p>Le site utilise des mécanismes de connexion, de sécurité et de personnalisation de l’interface. Aucun outil publicitaire ou de suivi d’audience tiers n’est intégré au code de cette version.</p>
    <h2>Connexion et sécurité</h2>
    <p>La session Supabase, enregistrée sous une clé commençant par <code>sb-</code>, permet de rester connecté. Elle peut être renouvelée et est retirée de cet appareil lors de la déconnexion.</p>
    <p>Lors de la connexion à Google, un cookie de vérification temporaire <code>deepflow_google_nonce</code> est utilisé par le serveur d’autorisation pendant dix minutes au maximum. Il sert à rattacher le retour de Google à la demande initiale.</p>
    <h2>Vos préférences et votre minuteur</h2>
    <p>Le thème et l’ordre choisi pour le menu sont conservés dans le navigateur sous <code>theme</code> et <code>deepflow.navigation.*</code> jusqu’à leur remplacement ou leur effacement. L’ordre du menu est propre au compte sur cet appareil.</p>
    <p>La clé <code>deepflow_focus_v2_*</code> permet de reprendre une session de concentration. Elle est retirée à la fin de la session ou à la déconnexion.</p>
    <h2>Effacer le stockage</h2>
    <p>Le service worker conserve des fichiers publics pour charger l’interface. Vous pouvez retirer les fichiers en cache, les cookies et les préférences dans les réglages de votre navigateur. Vous risquez alors de perdre un minuteur en cours et devrez vous reconnecter. Cette opération ne supprime pas votre compte.</p>
  </LegalPage>;
}
