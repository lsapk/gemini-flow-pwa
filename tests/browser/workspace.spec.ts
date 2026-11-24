import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const id = "11111111-1111-4111-8111-111111111111";
const user = {
  id,
  aud: "authenticated",
  role: "authenticated",
  email: "camille@example.test",
  email_confirmed_at: new Date().toISOString(),
  app_metadata: { provider: "email" },
  user_metadata: { display_name: "Camille" },
  created_at: new Date().toISOString(),
};
test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) =>
    console.error(`Browser error: ${error.message}`),
  );
});
async function backend(page: Page, { missingGoogle = false, admin = false, archives = false } = {}) {
  const tasks: Record<string, unknown>[] = [];
  const journalEntries = new Map<string, Record<string, unknown>>();
  const focusSessions = new Map<string, Record<string, unknown>>();
  let preferences = { notifications_enabled: true, focus_mode: false, sound_enabled: false };
  let credits = 5;
  await page.route("http://127.0.0.1:54321/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const path = url.pathname;
    const reply = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify(data),
      });
    if (request.method() === "OPTIONS") return reply({});
    if (path === "/auth/v1/token") {
      const token =
        Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
          "base64url",
        ) +
        "." +
        Buffer.from(
          JSON.stringify({
            sub: id,
            aud: "authenticated",
            role: "authenticated",
            exp: Math.floor(Date.now() / 1000) + 3600,
          }),
        ).toString("base64url") +
        ".test-signature";
      return reply({
        access_token: token,
        token_type: "bearer",
        refresh_token: "test-refresh",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user,
      });
    }
    if (path === "/auth/v1/user") return reply(user);
    if (path === "/auth/v1/logout") return reply({});
    if (path.endsWith("/user_roles")) return reply(admin ? [{ role: "admin" }] : []);
    if (path.endsWith("/user_settings")) {
      if (request.method() === "POST") {
        preferences = { ...preferences, ...request.postDataJSON() };
        return reply(null, 201);
      }
      return reply([preferences]);
    }
    if (path.endsWith("/rpc/get_ai_usage"))
      return reply({
        tier: "free",
        is_premium: false,
        daily_limit: 5,
        used: 5 - credits,
        remaining: credits,
        resets_at: new Date(Date.now() + 86400000).toISOString(),
      });
    if (path.endsWith("/functions/v1/google-api"))
      return missingGoogle
        ? reply(
            { code: "NOT_FOUND", message: "Requested function was not found" },
            404,
          )
        : reply({ configured: false, connected: false });
    if (path.endsWith("/functions/v1/check-subscription"))
      return reply({ subscribed: false, subscription_tier: "free" });
    if (path.endsWith("/functions/v1/verify-admin")) {
      const action = request.postDataJSON()?.action;
      if (action && !admin) return reply({}, 403);
      if (action === "directory") return reply({ profiles: [] });
      if (action === "history") return reply({ entries: [{ id, action: "restriction_levée", admin_email: user.email, created_at: user.created_at }] });
      if (action === "announcements") return reply({ announcements: [] });
      return reply({ isAdmin: admin });
    }
    if (path.endsWith("/functions/v1/ical-proxy"))
      return reply({ error: "Feed host unavailable" }, 503);
    if (/\/functions\/v1\/gemini-chat/.test(path)) {
      credits--;
      return reply({
        response: "Décomposez votre projet en trois étapes concrètes.",
      });
    }
    if (path.endsWith("/journal_entries")) {
      if (request.method() === "POST") {
        const entry = request.postDataJSON();
        journalEntries.set(entry.id, { ...entry, created_at: new Date().toISOString() });
        return reply({ id: entry.id }, 201);
      }
      return reply([...journalEntries.values()]);
    }
    if (path.endsWith("/focus_sessions")) {
      if (request.method() === "POST") {
        const entry = request.postDataJSON();
        focusSessions.set(entry.id, entry);
        return reply(null, 201);
      }
      return reply([...focusSessions.values()]);
    }
    if (path.endsWith("/assignments") && archives)
      return reply([{ id, title: "Projet de mécanique archivé", subject_id: null, due_date: "2026-09-23" }]);
    if (path.endsWith("/tasks")) {
      if (request.method() === "POST") {
        const body = request.postDataJSON();
        tasks.push({
          ...body,
          id: crypto.randomUUID(),
          user_id: id,
          completed: false,
          created_at: new Date().toISOString(),
        });
        return reply(null, 201);
      }
      if (request.method() === "DELETE") {
        const target = url.searchParams.get("id")?.slice(3);
        const index = tasks.findIndex((task) => task.id === target);
        const removed = tasks.splice(index, 1)[0];
        return reply(removed);
      }
      if (request.method() === "PATCH") {
        const target = url.searchParams.get("id")?.slice(3);
        const task = tasks.find((item) => item.id === target);
        Object.assign(task || {}, request.postDataJSON());
        return reply(task);
      }
      return reply(tasks);
    }
    if (path.endsWith("/student_profiles") || path.endsWith("/user_profiles"))
      return reply(null);
    if (request.method() === "HEAD")
      return route.fulfill({
        status: 200,
        headers: { "content-range": "0-0/0" },
      });
    return reply([]);
  });
}
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Adresse e-mail").fill("camille@example.test");
  await page
    .getByLabel("Mot de passe", { exact: true })
    .fill("test-password-local");
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Bonjour Camille." }),
  ).toBeVisible();
}
test("public preview, navigation and responsive layout", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Un esprit clair/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Explorer l’interface" }).click();
  await expect(
    page.getByText("Aperçu du design", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Bonjour Camille." }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `docs/preview-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Activer le thème sombre" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    path: `docs/preview-${info.project.name}-dark.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Activer le thème clair" }).click();
  if (info.project.name === "mobile") {
    const dock = page.getByRole("navigation", { name: "Navigation rapide" });
    await expect(dock.getByRole("link", { name: "Accueil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await dock.getByRole("button", { name: "Plus" }).click();
    const sheet = page.getByRole("dialog", { name: "Tout Deepflow" });
    await expect(sheet.getByRole("link", { name: "Habitudes" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dock.getByRole("button", { name: "Plus" })).toBeFocused();
    await dock.getByRole("link", { name: "Études" }).click();
  } else {
    await expect(
      page.getByRole("link", { name: "Crédits IA", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await page
      .getByRole("link", { name: "Espace étudiant", exact: true })
      .click();
  }
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});
test("authenticated task CRUD, student, Google and credits error states", async ({
  page,
}) => {
  await backend(page, { missingGoogle: true });
  await login(page);
  const shortcuts = page.getByRole("navigation", {
    name: "Raccourcis",
    exact: true,
  });
  await expect(
    shortcuts.getByRole("link", { name: "Objectifs" }),
  ).toHaveAttribute("href", "/goals");
  await expect(
    shortcuts.getByRole("link", { name: "Habitudes" }),
  ).toHaveAttribute("href", "/habits");
  await expect(
    shortcuts.getByRole("link", { name: "Assistant IA" }),
  ).toHaveAttribute("href", "/ai-assistant");
  await page.getByRole("link", { name: "Nouvelle tâche", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titre").fill("Préparer le TD de statistiques");
  await dialog.getByRole("button", { name: /Créer/ }).click();
  await expect(
    page.getByRole("heading", { name: "Préparer le TD de statistiques" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Supprimer", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Préparer le TD de statistiques" }),
  ).toHaveCount(0);
  await page.goto("/student");
  await expect(
    page.getByRole("heading", { name: "Votre semestre, au clair." }).first(),
  ).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter mes données", exact: true })
    .click();
  const file = await downloaded;
  const exported = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(exported.format).toBe("deepflow-student-workspace");
  expect(exported.modules).toEqual([]);
  expect(exported.revision_tasks).toEqual([]);
  await page.getByRole("tab", { name: "Connexions", exact: true }).click();
  await page
    .getByLabel("Lien privé iCalendar (facultatif)")
    .fill("https://edt.univ-lyon1.fr/export.ics?private=test");
  await page
    .getByRole("button", { name: "Actualiser l’aperçu depuis le lien" })
    .click();
  await expect(page.getByText(/Impossible de récupérer ce lien/)).toBeVisible();
  await page.goto("/calendar");
  await expect(
    page.getByRole("heading", { name: /calendrier/i }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Connexion Google indisponible" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "L’intégration Google n’est pas encore activée sur cette version de Deepflow.",
    ),
  ).toBeVisible();
  await page.goto("/connections");
  await expect(
    page.getByRole("heading", { name: /connexions/i }).first(),
  ).toBeVisible();
  await page.goto("/credits");
  await expect(page.getByRole("heading", { name: /5/ })).toBeVisible();
  await page.goto("/settings");
  await expect(
    page.getByRole("heading", { name: "Paramètres." }),
  ).toBeVisible();
});
test("all primary screens stay inside the viewport with the new materials", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 720 });
  await backend(page, { admin: true });

  async function visit(path: string) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(
        page.getByText("Cet écran n’a pas pu s’afficher."),
      ).toHaveCount(0);
      const viewport = await page.evaluate(() => ({
        width: window.innerWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      expect(
        viewport.scroll,
        `Horizontal overflow on ${path}`,
      ).toBeLessThanOrEqual(viewport.width + 1);
    });
  }

  for (const path of [
    "/",
    "/login",
    "/register",
    "/forgot-password",
    "/update-password",
    "/legal/privacy",
    "/legal/terms",
    "/legal/cookies",
    "/oauth/consent",
    "/page-inconnue",
  ]) {
    await visit(path);
    if (path === "/" || path === "/login")
      await page.screenshot({
        path: info.outputPath(path === "/" ? "landing.png" : "login.png"),
      });
  }
  await login(page);
  if (info.project.name === "mobile") {
    await page
      .getByRole("navigation", { name: "Navigation rapide" })
      .getByRole("button", { name: "Créer" })
      .click();
    await page
      .getByRole("dialog", { name: "Créer" })
      .getByRole("link", { name: "Nouvelle tâche" })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Votre prochain pas" }),
    ).toBeVisible();
    await page
      .getByRole("dialog", { name: "Votre prochain pas" })
      .getByRole("button", { name: "Fermer" })
      .click();
  } else {
    await page.setViewportSize({ width: 820, height: 900 });
    await visit("/dashboard");
    await expect(
      page.getByRole("navigation", { name: "Navigation principale" }),
    ).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  for (const path of [
    "/dashboard",
    "/tasks",
    "/student",
    "/calendar",
    "/goals",
    "/habits",
    "/journal",
    "/focus",
    "/ai-assistant",
    "/analysis",
    "/profile",
    "/connections",
    "/credits",
    "/settings",
    "/support",
    "/developers",
    "/admin",
  ]) {
    await visit(path);
  }
  expect(errors).toEqual([]);
});

test("explicit AI request spends one displayed credit, no automatic calls", async ({
  page,
}) => {
  let calls = 0;
  page.on("request", (request) => {
    if (request.url().includes("/functions/v1/gemini-")) calls++;
  });
  await backend(page);
  await login(page);
  await page.goto("/ai-assistant");
  await expect(
    page.getByRole("link", { name: "5 crédits disponibles" }),
  ).toBeVisible();
  expect(calls).toBe(0);
  await page
    .getByLabel("Votre message à l’assistant")
    .fill("Aide-moi à préparer mon projet");
  await page.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(
    page.getByText("Décomposez votre projet en trois étapes concrètes."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "4 crédits disponibles" }),
  ).toBeVisible();
  expect(calls).toBe(1);
});

async function openPersonalPage(page: Page, name: string, mobile: boolean) {
  if (mobile) {
    await page.getByRole("button", { name: "Plus", exact: true }).click();
    await page.getByRole("dialog", { name: "Tout Deepflow" }).getByRole("link", { name, exact: true }).click();
  } else {
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name, exact: true }).click();
  }
}

async function openDashboard(page: Page, mobile: boolean) {
  if (mobile) {
    await page.getByRole("link", { name: "Vue d’ensemble Deepflow" }).click();
  } else {
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Vue d’ensemble" }).click();
  }
}

test("administration is reachable from both menus and loads the action history", async ({ page }, info) => {
  await backend(page, { admin: true });
  await login(page);
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Plus", exact: true }).click();
    await page.getByRole("dialog", { name: "Tout Deepflow" }).getByRole("link", { name: "Administration" }).click();
  } else {
    await page.getByRole("navigation", { name: "Services" }).getByRole("link", { name: "Administration" }).click();
  }
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Utilisateurs", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Historique" }).click();
  await expect(page.getByText("restriction levée", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Annonces" }).click();
  await expect(page.getByRole("heading", { name: "Annonces enregistrées" })).toBeVisible();
});

test("a non-admin account cannot enter the admin space", async ({ page }) => {
  await backend(page);
  await login(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Accès réservé à l’administration" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Administration", exact: true })).toHaveCount(0);
});

test("legacy study and reflection links work and older assignments can be read", async ({ page }) => {
  await backend(page, { archives: true });
  await login(page);
  await page.goto("/etudes?tab=schedule");
  await expect(page).toHaveURL(/\/student\?tab=schedule$/);
  await page.getByRole("link", { name: "Archives étudiantes", exact: true }).click();
  await expect(page.getByText("Projet de mécanique archivé", { exact: true })).toBeVisible();
  await page.goto("/reflection");
  await expect(page).toHaveURL(/\/journal\?tab=reflection$/);
  await expect(page.getByRole("button", { name: "Réflexion", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("focus accepts a custom duration and restores manual history", async ({ page }, info) => {
  await backend(page);
  await login(page);
  await openPersonalPage(page, "Concentration", info.project.name === "mobile");
  await page.getByLabel("Durée du minuteur en minutes").fill("42");
  await expect(page.getByRole("timer")).toContainText("42:00");
  await page.getByText("Ajouter une session passée", { exact: true }).click();
  await page.getByLabel("Titre de la session passée").fill("Physique hors minuteur");
  await page.getByLabel("Début en heure de Paris").fill("2026-10-05T09:00");
  const saved = page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/rest/v1/focus_sessions"));
  await page.getByRole("button", { name: "Enregistrer la session passée" }).click();
  expect((await saved).postDataJSON()).toMatchObject({
    user_id: id, title: "Physique hors minuteur", duration: 25,
    started_at: "2026-10-05T07:00:00.000Z", completed_at: "2026-10-05T07:25:00.000Z",
  });
  await expect(page.getByText("Physique hors minuteur", { exact: true })).toBeVisible();
});

test("briefing is drafted without spending credits and reminder preferences persist", async ({ page }) => {
  await backend(page);
  await login(page);
  let calls = 0;
  page.on("request", (request) => {
    if (request.url().includes("/functions/v1/gemini-chat")) calls++;
  });
  await page.getByRole("link", { name: "Préparer ma journée" }).click();
  await expect(page.getByLabel("Votre message à l’assistant")).toHaveValue(/préparer ma journée/);
  await expect(page.getByRole("link", { name: "5 crédits disponibles" })).toBeVisible();
  expect(calls).toBe(0);

  await page.goto("/settings");
  const reminders = page.getByLabel("Afficher les rappels de tâches dans Deepflow");
  const focus = page.getByLabel("Reporter les rappels pendant le minuteur Focus");
  await expect(reminders).toBeChecked();
  await focus.click();
  await expect(focus).toBeChecked();
  await reminders.click();
  await expect(reminders).not.toBeChecked();
  await expect(focus).toBeDisabled();
  await page.reload();
  await expect(reminders).toBeEnabled();
  await expect(reminders).not.toBeChecked();
  await expect(focus).toBeChecked();
});

test("journal and reflection drafts survive route changes offline and the entry can be saved after reconnecting", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await backend(page);
  await login(page);
  await openPersonalPage(page, "Journal", mobile);
  await page.getByRole("button", { name: "Écrire une nouvelle entrée" }).click();
  const entry = page.getByPlaceholder("Cher journal...");
  await entry.fill("Un brouillon conservé dans cet onglet.");
  await page.getByRole("button", { name: "Réflexion", exact: true }).click();
  const reflection = page.getByPlaceholder("Explorez cette question sans filtre...");
  await reflection.fill("Ma réponse à cette question.");
  const question = await page.getByRole("heading", { level: 2 }).innerText();
  await openDashboard(page, mobile);
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.context().setOffline(true);
  await openPersonalPage(page, "Journal", mobile);
  await expect(reflection).toHaveValue("Ma réponse à cette question.");
  await expect(page.getByRole("heading", { name: question })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enregistrer", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Journal", exact: true }).click();
  await expect(entry).toHaveValue("Un brouillon conservé dans cet onglet.");
  await entry.fill("Mise à jour écrite hors ligne.");

  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Mise à jour écrite hors ligne.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Écrire une nouvelle entrée" })).toBeVisible();
  await page.getByRole("button", { name: "Réflexion", exact: true }).click();
  await expect(reflection).toHaveValue("Ma réponse à cette question.");
});

test("a focus session finishes on another route and saves once after reconnecting", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await backend(page);
  await login(page);
  await openPersonalPage(page, "Concentration", mobile);
  await page.clock.install();
  await page.getByLabel("Sur quoi allez-vous avancer ?").fill("Réviser une leçon");
  await page.getByRole("button", { name: "15 min", exact: true }).click();
  await page.getByRole("button", { name: "Commencer ma session" }).click();
  await expect(page.getByRole("timer")).toContainText("15:00");
  await openDashboard(page, mobile);
  await expect(page.getByRole("link", { name: /Minuteur en cours/ })).toBeVisible();
  let writes = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/rest/v1/focus_sessions")) writes++;
  });
  await page.context().setOffline(true);
  await page.clock.fastForward(15 * 60 * 1_000);
  await expect(page.getByRole("link", { name: /Enregistrement en attente/ })).toBeVisible();
  expect(writes).toBe(0);

  const saved = page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/rest/v1/focus_sessions"));
  await page.context().setOffline(false);
  expect((await saved).postDataJSON()).toMatchObject({ user_id: id, title: "Réviser une leçon", duration: 15 });
  await expect(page.getByRole("link", { name: /Enregistrement en attente|Session terminée/ })).toHaveCount(0);
  expect(writes).toBe(1);
});

test("AI history respects context consent and a local copy restores without sharing enabled", async ({ page }) => {
  await backend(page);
  await login(page);
  await page.goto("/ai-assistant");
  await expect(page.getByRole("link", { name: "5 crédits disponibles" })).toBeVisible();
  const personalize = page.getByLabel(/Inclure mes tâches/);
  const journal = page.getByLabel(/Envoyer aussi mon journal/);
  const history = page.getByLabel(/Envoyer aussi les messages précédents/);
  const send = async (message: string) => {
    await page.getByLabel("Votre message à l’assistant").fill(message);
    const response = page.waitForResponse((result) => result.request().method() === "POST" && result.url().includes("/functions/v1/gemini-chat"));
    await page.getByRole("button", { name: "Envoyer le message" }).click();
    const request = (await response).request();
    await expect(page.getByLabel("Votre message à l’assistant")).toBeEnabled();
    return request.postDataJSON().context;
  };
  await expect(history).not.toBeChecked();
  await personalize.check();
  await journal.check();
  expect(await send("Une réponse avec mon journal")).toMatchObject({ include_journal: true });
  await personalize.uncheck();
  await history.check();
  expect(await send("Une nouvelle question ordinaire")).not.toHaveProperty("recent_messages");
  const followUp = await send("Je veux des exemples");
  expect(followUp.recent_messages).toHaveLength(2);
  expect(followUp.recent_messages[0]).toEqual({ role: "user", content: "Une nouvelle question ordinaire" });

  await page.getByRole("button", { name: "Enregistrer dans ce navigateur" }).click();
  await page.reload();
  await expect(page.getByText("Une nouvelle question ordinaire", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Restaurer la copie" }).click();
  await expect(page.getByText("Une nouvelle question ordinaire", { exact: true })).toBeVisible();
  await expect(history).not.toBeChecked();
  await expect(personalize).not.toBeChecked();
  await expect(journal).not.toBeChecked();
  expect(await send("Un nouveau message")).not.toHaveProperty("recent_messages");
});
