import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Download, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { encodeCsv } from "@/lib/csv";
import { readAllPages } from "@/lib/pagination";

type DirectoryProfile = {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  admin: boolean;
  restricted: boolean;
};

type AdminActivity = {
  id: string;
  action: string;
  admin_email: string;
  target_user_email: string | null;
  created_at: string;
};

type AdminAnnouncement = {
  id: string;
  title: string;
  content: string;
  is_active: boolean;
  created_at: string;
};

const adminDate = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

function AdminRecords({ userId, announcements }: { userId: string; announcements: boolean }) {
  const action = announcements ? "announcements" : "history";
  const query = useQuery({
    queryKey: ["admin-records", userId, action],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<{
        entries?: AdminActivity[];
        announcements?: AdminAnnouncement[];
      }>("verify-admin", { body: { action } });
      const rows = announcements ? data?.announcements : data?.entries;
      if (error || !Array.isArray(rows)) throw error ?? new Error("Réponse invalide.");
      return rows;
    },
  });
  if (query.isPending) return <p role="status">Chargement…</p>;
  if (query.isError) return (
    <div role="alert" className="space-y-3">
      <p>Impossible de charger cet historique.</p>
      <Button variant="outline" onClick={() => void query.refetch()}>Réessayer</Button>
    </div>
  );
  if (query.data.length === 0) return <p className="text-sm text-muted-foreground">Aucune donnée enregistrée.</p>;
  return (
    <ul className="divide-y">
      {query.data.map((row) => (
        <li key={row.id} className="space-y-1 break-words py-3 text-sm">
          <p className="font-medium">{"title" in row ? row.title : row.action.replaceAll("_", " ")}</p>
          <p className="text-xs text-muted-foreground">
            {adminDate.format(new Date(row.created_at))} · {"is_active" in row
              ? row.is_active ? "Active" : "Archivée"
              : [row.admin_email, row.target_user_email].filter(Boolean).join(" → ")}
          </p>
          {"content" in row && <p className="whitespace-pre-wrap">{row.content}</p>}
        </li>
      ))}
    </ul>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [restrictedOnly, setRestrictedOnly] = useState(false);
  const verification = useQuery({
    queryKey: ["admin-verification", user?.id],
    enabled: Boolean(user),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("verify-admin");
      if (error) throw error;
      return data?.isAdmin === true;
    },
  });
  const directory = useQuery({
    queryKey: ["admin-directory", user?.id],
    enabled: verification.data === true,
    queryFn: async () => {
      return readAllPages<DirectoryProfile>(async (offset) => {
        const { data, error } = await supabase.functions.invoke<{
          profiles: DirectoryProfile[];
        }>("verify-admin", {
          body: { action: "directory", offset },
        });
        if (error) throw error;
        if (!Array.isArray(data?.profiles))
          throw new Error("Réponse de l’annuaire invalide.");
        return { data: data.profiles, error: null };
      });
    },
  });
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("fr");
    return (directory.data ?? []).filter((profile) =>
      (!restrictedOnly || profile.restricted) &&
      `${profile.email ?? ""} ${profile.display_name ?? ""}`
        .toLocaleLowerCase("fr")
        .includes(term),
    );
  }, [directory.data, restrictedOnly, search]);
  const exportCsv = () => {
    if (!directory.data) return;
    const csv = encodeCsv([
      [
        "Email",
        "Nom",
        "Date d’inscription",
        "Restriction enregistrée",
        "Admin",
      ],
      ...filtered.map((profile) => [
        profile.email,
        profile.display_name,
        profile.created_at,
        profile.restricted ? "Oui" : "Non",
        profile.admin ? "Oui" : "Non",
      ]),
    ]);
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `deepflow-utilisateurs-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (verification.isPending)
    return <p role="status">Vérification des droits…</p>;
  if (verification.isError)
    return (
      <div className="panel p-6" role="alert">
        <p>Les droits d’administration ne peuvent pas être vérifiés.</p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => void verification.refetch()}
        >
          Réessayer
        </Button>
      </div>
    );
  if (!verification.data)
    return (
      <div className="panel space-y-4 p-6" role="alert">
        <h1 className="text-xl font-semibold">Accès réservé à l’administration</h1>
        <p className="text-sm text-muted-foreground">Ce compte n’a pas le rôle administrateur.</p>
        <Button asChild variant="outline"><Link to="/dashboard">Retour à la vue d’ensemble</Link></Button>
      </div>
    );

  return (
    <div className="max-w-5xl space-y-6">
      <div className="page-intro">
        <p className="eyebrow mb-3">SUPERVISION</p>
        <h1 className="page-title">
          Administration<span className="text-primary">.</span>
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Annuaire accessible après vérification des droits d’administration par
          le serveur.
        </p>
      </div>
      <section className="panel flex gap-3 p-5">
        <ShieldCheck className="shrink-0 text-primary" size={20} />
        <p className="text-sm leading-relaxed text-muted-foreground">
          Les crédits et abonnements sont calculés côté serveur à partir des
          paiements vérifiés. Leur modification et la suppression globale des
          données ne sont pas proposées dans cette interface.
        </p>
      </section>
      <Tabs defaultValue="users" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="users">Utilisateurs</TabsTrigger>
          <TabsTrigger value="history">Historique</TabsTrigger>
          <TabsTrigger value="announcements">Annonces</TabsTrigger>
        </TabsList>
      <TabsContent value="users" className="panel p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">Utilisateurs</h2>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={directory.isFetching}
              onClick={() => void directory.refetch()}
              className="gap-2"
            >
              <RefreshCw size={16} />
              Actualiser
            </Button>
            <Button
              variant="outline"
              onClick={exportCsv}
              disabled={!directory.data || directory.isError}
              className="gap-2"
            >
              <Download size={16} />
              Exporter
            </Button>
          </div>
        </div>
        <label className="relative block max-w-md">
          <Search
            aria-hidden="true"
            size={16}
            className="absolute left-3 top-3 text-muted-foreground"
          />
          <span className="sr-only">Rechercher un utilisateur</span>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Adresse ou nom…"
            className="pl-10"
          />
        </label>
        <label className="mt-4 flex w-fit items-center gap-2 text-sm">
          <input type="checkbox" checked={restrictedOnly} onChange={(event) => setRestrictedOnly(event.target.checked)} />
          Comptes avec restriction enregistrée
        </label>
        {directory.isPending ? (
          <p role="status" className="mt-5">
            Chargement des utilisateurs…
          </p>
        ) : directory.isError ? (
          <p role="alert" className="mt-5 text-destructive">
            Les utilisateurs n’ont pas pu être chargés. Actualisez pour
            réessayer.
          </p>
        ) : (
          <>
            <p className="my-4 text-xs text-muted-foreground">
              {filtered.length} résultat(s) sur {directory.data.length}{" "}
              profil(s) accessible(s). L’export respecte la recherche.
            </p>
            <ul className="divide-y">
              {filtered.map((profile) => (
                <li
                  key={profile.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <div className="min-w-0">
                    <p className="break-all text-sm font-medium">
                      {profile.email || "Adresse non renseignée"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {profile.display_name || "Sans nom"}
                    </p>
                  </div>
                  <div className="flex gap-2 text-xs">
                    {profile.admin && (
                      <span className="rounded-full bg-primary/10 px-3 py-1 text-primary">
                        Admin
                      </span>
                    )}
                    {profile.restricted && (
                      <span className="rounded-full bg-destructive/10 px-3 py-1 text-destructive">
                        Restriction enregistrée
                      </span>
                    )}
                  </div>
                </li>
              ))}
              {!filtered.length && (
                <li className="py-6 text-sm text-muted-foreground">
                  Aucun profil ne correspond à cette recherche.
                </li>
              )}
            </ul>
          </>
        )}
      </TabsContent>
      <TabsContent value="history" className="panel space-y-3 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Dernières actions administratives</h2>
        <AdminRecords userId={user!.id} announcements={false} />
      </TabsContent>
      <TabsContent value="announcements" className="panel space-y-3 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Annonces enregistrées</h2>
        <AdminRecords userId={user!.id} announcements />
      </TabsContent>
      </Tabs>
    </div>
  );
}
