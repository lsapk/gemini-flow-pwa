import React from "react";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useAIItemAssistant } from "@/hooks/useAIItemAssistant";
import { Habit } from "@/types";
import { Sparkles, Loader2 } from "lucide-react";
import { habitFrequency, maxHabitTarget, normalizeDaysOfWeek } from "@/lib/habit-progress";
import { readAllPages } from "@/lib/pagination";

interface CreateHabitFormProps {
  onSuccess: () => void;
  habit?: (Habit & { linked_goal_id?: string | null }) | null;
}

interface Goal {
  id: string;
  title: string;
}

export default function CreateHabitForm({ onSuccess, habit }: CreateHabitFormProps) {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    frequency: 'daily',
    category: '',
    target: 1,
    linked_goal_id: 'none',
    days_of_week: [] as number[]
  });
  const [loading, setLoading] = useState(false);
  const [goals, setGoals] = useState<Goal[]>([]);

  const { user } = useAuth();
  const { toast } = useToast();
  const { suggest, isLoading: isAILoading } = useAIItemAssistant();
  const userId = user?.id;
  const linkedGoalId = habit?.linked_goal_id;
  const maxTarget = maxHabitTarget(formData);

  useEffect(() => {
    if (habit) {
      setFormData({
        title: habit.title,
        description: habit.description || '',
        frequency: habitFrequency(habit.frequency),
        category: habit.category || '',
        target: habit.target,
        linked_goal_id: habit.linked_goal_id ?? 'none',
        days_of_week: normalizeDaysOfWeek(habit.days_of_week) ?? []
      });
    } else {
      setFormData({
        title: '',
        description: '',
        frequency: 'daily',
        category: '',
        target: 1,
        linked_goal_id: 'none',
        days_of_week: []
      });
    }
  }, [habit]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setGoals([]);
    void readAllPages((from, to) => {
      const query = supabase.from('goals').select('id, title').eq('user_id', userId)
        .order('created_at', { ascending: false }).order('id').range(from, to)
        .abortSignal(controller.signal);
      return linkedGoalId
        ? query.or(`completed.eq.false,id.eq.${linkedGoalId}`)
        : query.eq('completed', false);
    }).then((rows) => {
      if (!controller.signal.aborted) setGoals(rows);
    }).catch((error) => {
      if (!controller.signal.aborted) console.error('Error fetching goals:', error);
    });
    return () => controller.abort();
  }, [linkedGoalId, userId]);

  const updateFrequency = (frequency: string, updates: Partial<typeof formData> = {}) => {
    setFormData((previous) => {
      const next = { ...previous, ...updates, frequency: habitFrequency(frequency) };
      return { ...next, target: Math.min(next.target, maxHabitTarget(next)) };
    });
  };

  const handleAISuggest = async () => {
    if (!formData.title.trim()) {
      toast({ title: "Erreur", description: "Entrez d'abord un titre.", variant: "destructive" });
      return;
    }
    const result = await suggest({ type: "habit", title: formData.title });
    if (result && 'frequency' in result) {
      updateFrequency(result.frequency || formData.frequency, {
        description: result.description || formData.description,
        category: result.category || formData.category,
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !formData.title.trim()) {
      toast({ title: "Erreur", description: "Le titre est obligatoire.", variant: "destructive" });
      return;
    }
    if (!Number.isInteger(formData.target) || formData.target < 1 || formData.target > maxTarget) {
      toast({ title: "Objectif invalide", description: `Choisissez entre 1 et ${maxTarget} validations.`, variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const habitData = {
        title: formData.title.trim(),
        description: formData.description.trim() || null,
        frequency: formData.frequency,
        category: formData.category.trim() || null,
        target: formData.target,
        user_id: user.id,
        linked_goal_id: formData.linked_goal_id === 'none' ? null : formData.linked_goal_id,
        days_of_week: formData.days_of_week.length > 0 ? formData.days_of_week : null
      };

      if (habit) {
        const { data: updatedHabit, error } = await supabase
          .from('habits')
          .update({ ...habitData, updated_at: new Date().toISOString() })
          .eq('id', habit.id)
          .eq('user_id', user.id)
          .select('id')
          .single();
        if (error) throw error;
        if (!updatedHabit) throw new Error("Habitude introuvable ou non autorisée");
        toast({ title: "Habitude modifiée", description: "Votre habitude a été mise à jour avec succès." });
      } else {
        const { data: createdHabit, error } = await supabase
          .from('habits')
          .insert(habitData)
          .select('id')
          .single();
        if (error) throw error;
        if (!createdHabit) throw new Error("Création de l'habitude impossible");
        toast({ title: "Habitude créée", description: "Votre nouvelle habitude a été créée avec succès." });
      }


      onSuccess();
    } catch (error) {
      console.error('Error saving habit:', error);
      toast({ title: "Erreur", description: "Impossible de sauvegarder l'habitude.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="title">Titre *</Label>
        <Input
          id="title"
          value={formData.title}
          onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
          placeholder="Ex: Faire du sport"
          required
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <Label htmlFor="description">Description</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleAISuggest}
            disabled={isAILoading || !formData.title.trim()}
            className="h-7 gap-1.5 text-xs text-primary hover:text-primary/80"
          >
            {isAILoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isAILoading ? "Génération..." : "✨ Remplir avec l'IA"}
          </Button>
        </div>
        {isAILoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-4 w-2/3 rounded-lg" />
          </div>
        ) : (
          <Textarea
            id="description"
            value={formData.description}
            onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
            placeholder="Description optionnelle de l'habitude"
            rows={3}
          />
        )}
      </div>

      <div>
        <Label htmlFor="frequency">Fréquence *</Label>
        {isAILoading ? (
          <Skeleton className="h-10 w-full rounded-xl" />
        ) : (
          <Select
            value={formData.frequency}
            onValueChange={updateFrequency}
          >
            <SelectTrigger>
              <SelectValue placeholder="Choisir la fréquence" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Quotidienne</SelectItem>
              <SelectItem value="weekly">Hebdomadaire</SelectItem>
              <SelectItem value="monthly">Mensuelle</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      <div>
        <Label htmlFor="category">Catégorie</Label>
        {isAILoading ? (
          <Skeleton className="h-10 w-full rounded-xl" />
        ) : (
          <Input
            id="category"
            value={formData.category}
            onChange={(e) => setFormData(prev => ({ ...prev, category: e.target.value }))}
            placeholder="Ex: Santé, Travail, Personnel"
          />
        )}
      </div>

      {formData.frequency !== 'daily' && <div>
        <Label htmlFor="target">{formData.frequency === 'weekly' ? 'Validations par semaine' : 'Validations par mois'}</Label>
        <Input
          id="target"
          type="number"
          min="1"
          max={maxTarget}
          step="1"
          value={formData.target}
          onChange={(e) => setFormData(prev => ({ ...prev, target: parseInt(e.target.value) || 1 }))}
          placeholder="1"
        />
      </div>}

      <div>
        <Label>Jours de la semaine (optionnel)</Label>
        <p className="text-xs text-muted-foreground mb-2">
          Laissez vide pour tous les jours, ou sélectionnez des jours spécifiques
        </p>
        <div className="grid grid-cols-7 gap-2 mt-2">
          {[
            { label: 'Dim', value: 0 },
            { label: 'Lun', value: 1 },
            { label: 'Mar', value: 2 },
            { label: 'Mer', value: 3 },
            { label: 'Jeu', value: 4 },
            { label: 'Ven', value: 5 },
            { label: 'Sam', value: 6 }
          ].map((day) => (
            <div key={day.value} className="flex flex-col items-center space-y-1">
              <span className="text-xs text-muted-foreground">{day.label}</span>
              <Checkbox
                checked={formData.days_of_week.includes(day.value)}
                onCheckedChange={(checked) => {
                  const days = checked === true
                    ? [...formData.days_of_week, day.value]
                    : formData.days_of_week.filter((value) => value !== day.value);
                  updateFrequency(formData.frequency, { days_of_week: days });
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div>
        <Label htmlFor="linked_goal">Lier à un objectif</Label>
        <Select
          value={formData.linked_goal_id}
          onValueChange={(value) => setFormData(prev => ({ ...prev, linked_goal_id: value }))}
        >
          <SelectTrigger>
            <SelectValue placeholder="Choisir un objectif (optionnel)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Aucun objectif</SelectItem>
            {linkedGoalId && !goals.some((goal) => goal.id === linkedGoalId) && (
              <SelectItem value={linkedGoalId}>Objectif lié</SelectItem>
            )}
            {goals.map((goal) => (
              <SelectItem key={goal.id} value={goal.id}>
                {goal.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>




      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Sauvegarde..." : (habit ? "Modifier" : "Créer")}
      </Button>
    </form>
  );
}
