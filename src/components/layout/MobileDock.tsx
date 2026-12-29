import { NavLink, useLocation } from "react-router-dom";
import { ChevronRight, Ellipsis } from "lucide-react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  accountGroup,
  agendaItem,
  focusItem,
  habitsItem,
  homeItem,
  navigationGroups,
  tasksItem,
} from "./navigation";

const extraGroups = [
  {
    label: "Espaces",
    items: [agendaItem, ...navigationGroups.slice(1).flatMap(({ items }) => items)],
  },
  accountGroup,
];

export default function MobileDock({ preview, admin }: { preview: boolean; admin: boolean }) {
  const { pathname } = useLocation();
  const home = preview ? { ...homeItem, path: "/preview" } : homeItem;
  const tabs = [home, tasksItem, habitsItem, { ...focusItem, label: "Focus" }];
  const inMenu = extraGroups.some(({ items }) =>
    items.some(({ path }) => path === pathname),
  );

  return (
    <nav className="mobile-dock md:hidden" aria-label="Navigation rapide">
      {tabs.map(({ path, label, icon: Icon }) => (
        <NavLink key={path} to={path} end className="dock-item">
          <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
      <Sheet>
        <SheetTrigger className="dock-item" data-selected={inMenu || undefined}>
          <Ellipsis size={21} aria-hidden="true" />
          <span>Plus</span>
        </SheetTrigger>
        <SheetContent side="bottom" className="dock-sheet">
          <SheetTitle className="sheet-heading">Tout Deepflow</SheetTitle>
          <SheetDescription className="sr-only">Choisissez une destination.</SheetDescription>
          {admin && <SheetClose asChild><NavLink className="sheet-link" to="/admin">Administration</NavLink></SheetClose>}
          {extraGroups.map(({ label, items }) => (
            <div key={label} className="mt-4">
              <p className="nav-caption">{label}</p>
              <div className="grid gap-1">
                {items.map(({ path, label, icon: Icon }) => (
                  <SheetClose asChild key={path}>
                    <NavLink className="sheet-link" to={path} end>
                      <Icon size={18} aria-hidden="true" />
                      {label}
                      <ChevronRight className="ml-auto" size={14} aria-hidden="true" />
                    </NavLink>
                  </SheetClose>
                ))}
              </div>
            </div>
          ))}
        </SheetContent>
      </Sheet>
    </nav>
  );
}
