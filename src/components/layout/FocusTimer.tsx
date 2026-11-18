import { Link } from "react-router-dom";
import { Timer } from "lucide-react";
import { useFocusController } from "./FocusController";

export function FocusTimer() {
  const controller = useFocusController();
  if (!controller?.session) return null;

  const { session, seconds, saveError } = controller;
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainder = String(seconds % 60).padStart(2, "0");
  const status =
    session.finishedAt !== undefined
      ? saveError
        ? "Enregistrement en attente"
        : "Session terminée"
      : session.deadline === null
        ? "Minuteur en pause"
        : "Minuteur en cours";

  return (
    <Link
      to="/focus"
      aria-label={`Concentration. ${status}. ${minutes} minutes et ${remainder} secondes restantes.`}
      className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs tabular-nums"
    >
      <Timer size={15} aria-hidden="true" />
      {session.finishedAt !== undefined ? (
        <span>Focus</span>
      ) : (
        <span>{minutes}:{remainder}</span>
      )}
    </Link>
  );
}
