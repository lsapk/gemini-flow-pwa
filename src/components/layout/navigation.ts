import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  CircleCheck,
  CircleHelp,
  ClipboardList,
  Coins,
  GraduationCap,
  House,
  Link2,
  Settings2,
  Sparkles,
  Target,
  Timer,
  UserRound,
} from "lucide-react";

export const homeItem = {
  label: "Aujourd’hui",
  path: "/dashboard",
  icon: House,
};
export const tasksItem = {
  label: "Tâches",
  path: "/tasks",
  icon: ClipboardList,
};
export const agendaItem = {
  label: "Calendrier",
  path: "/calendar",
  icon: CalendarDays,
};
export const habitsItem = {
  label: "Habitudes",
  path: "/habits",
  icon: CircleCheck,
};
export const focusItem = {
  label: "Concentration",
  path: "/focus",
  icon: Timer,
};

export const navigationGroups = [
  {
    label: "Au quotidien",
    items: [homeItem, tasksItem, agendaItem, habitsItem, focusItem],
  },
  {
    label: "Vos espaces",
    items: [
      { label: "Études", path: "/student", icon: GraduationCap },
      { label: "Objectifs", path: "/goals", icon: Target },
      { label: "Journal", path: "/journal", icon: BookOpen },
      { label: "Analyse", path: "/analysis", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Outils",
    items: [{ label: "Assistant IA", path: "/ai-assistant", icon: Sparkles }],
  },
];

export const accountGroup = {
  label: "Compte",
  items: [
    { label: "Paramètres", path: "/settings", icon: Settings2 },
    { label: "Connexions", path: "/connections", icon: Link2 },
    { label: "Crédits IA", path: "/credits", icon: Coins },
    { label: "Profil IA", path: "/profile", icon: UserRound },
    { label: "Aide et support", path: "/support", icon: CircleHelp },
  ],
};

export const workspaceTitles: Record<string, string> = {
  ...Object.fromEntries(
    [...navigationGroups, accountGroup].flatMap(({ items }) =>
      items.map(({ label, path }) => [path, label]),
    ),
  ),
  "/preview": homeItem.label,
  "/developers": "API développeurs",
  "/admin": "Administration",
};
