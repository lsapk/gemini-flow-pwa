import { useRef, useState } from "react";
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Target, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import AutoPilot from '@/pages/AutoPilot';
import { motion, AnimatePresence } from 'framer-motion';
import { Goal } from '@/types';
import { toast } from 'sonner';
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { SubobjectiveList } from './SubobjectiveList';
import { ItemCard, FilterBar, ViewMode } from "@/components/shared/ItemCard";
import { Progress } from "@/components/ui/progress";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface GoalListProps {
  goals: Goal[];
  loading: boolean;
  onEdit: (goal: Goal) => void;
  onDelete: (goalId: string) => void;
  onReorder?: (goals: Goal[]) => void;
  onRefresh?: () => void;
}

interface SortableGoalCardProps {
  goal: Goal;
  onEdit: (goal: Goal) => void;
  onDelete: (goalId: string) => void;
  userId: string | undefined;
  isExpanded: boolean;
  onToggleExpanded: (goalId: string) => void;
  onRefresh?: () => void;
}

function SortableGoalCard({ 
  goal, 
  onEdit, 
  onDelete, 
  userId,
  isExpanded,
  onToggleExpanded,
  onRefresh 
}: SortableGoalCardProps) {
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const progressWrite = useRef(false);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: goal.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const updateProgress = async (progress: number) => {
    if (!userId || goal.hasSubobjectives || progressWrite.current) return;
    progressWrite.current = true;
    try {
      const { data, error } = await supabase.from("goals")
        .update({ progress, completed: progress === 100 })
        .eq("id", goal.id).eq("user_id", userId)
        .eq("progress", goal.progress).eq("completed", goal.completed)
        .select("progress").single();
      if (error || data.progress !== progress) throw error ?? new Error("Goal progress changed");
      toast.success(progress === 100 ? "Objectif terminé !" : goal.completed ? "Objectif réactivé !" : "Progression mise à jour");
    } catch (error) {
      console.error("Error updating goal progress:", error);
      toast.error("Impossible de mettre à jour la progression");
    } finally {
      await onRefresh?.();
      progressWrite.current = false;
    }
  };

  return (
    <div ref={setNodeRef} style={style}>
      <ItemCard
        type="goal"
        data={goal}
        variant={isExpanded ? 'expanded' : 'standard'}
        onComplete={goal.hasSubobjectives ? undefined : () => updateProgress(goal.completed ? 0 : 100)}
        onEdit={() => onEdit(goal)}
        onDelete={() => onDelete(goal.id)}
        isDragging={isDragging}
        dragHandleProps={{ listeners, attributes }}
      >
        {/* Goal-specific content */}
        <div className="space-y-3">
          {/* Progress Section */}
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-medium">{goal.progress}%</span>
                {goal.hasSubobjectives && (
                  <span className="text-xs text-muted-foreground">Selon les sous-objectifs</span>
                )}
                {!goal.hasSubobjectives && !goal.completed && goal.progress < 100 && (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="h-6 px-2 text-xs"
                    onClick={() => updateProgress(Math.min(100, goal.progress + 10))}
                  >
                    +10%
                  </Button>
                )}
              </div>
              <Progress value={goal.progress} className="h-2" />
            </div>
          </div>
          
          {/* AI Roadmap shortcut */}
          {!goal.completed && (
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                setRoadmapOpen(true);
              }}
              className="w-full h-8 text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Générer une roadmap IA
            </Button>
          )}

          {/* Subobjectives toggle */}
          <div className="pt-2 border-t">
            <button
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); onToggleExpanded(goal.id); }}
              className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full"
            >
              <span className="flex-1 text-left">Sous-objectifs</span>
              <motion.span
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ duration: 0.2 }}
              >
                ▼
              </motion.span>
            </button>
          </div>

          {/* Subobjectives List */}
          <AnimatePresence>
            {isExpanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <SubobjectiveList goalId={goal.id} onProgressChange={onRefresh} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </ItemCard>

      <Dialog open={roadmapOpen} onOpenChange={setRoadmapOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              Roadmap IA — {goal.title}
            </DialogTitle>
          </DialogHeader>
          {roadmapOpen && (
            <AutoPilot
              embedded
              presetObjective={goal.title}
              presetGoalId={goal.id}
              onApplied={() => {
                setRoadmapOpen(false);
                onRefresh?.();
              }}
            />
          )}

        </DialogContent>
      </Dialog>
    </div>
  );
}

export const GoalList = ({ goals, loading, onEdit, onDelete, onReorder, onRefresh }: GoalListProps) => {
  const { user } = useAuth();
  const [expandedGoals, setExpandedGoals] = useState<Set<string>>(new Set());
  const [searchValue, setSearchValue] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const toggleExpanded = (goalId: string) => {
    const newExpanded = new Set(expandedGoals);
    if (newExpanded.has(goalId)) {
      newExpanded.delete(goalId);
    } else {
      newExpanded.add(goalId);
    }
    setExpandedGoals(newExpanded);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (over && active.id !== over.id) {
      const oldIndex = goals.findIndex((g) => g.id === active.id);
      const newIndex = goals.findIndex((g) => g.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return;
      const newGoals = arrayMove(goals, oldIndex, newIndex);
      onReorder?.(newGoals);
    }
  };


  const filteredGoals = goals.filter(goal => {
    const matchesSearch = goal.title.toLowerCase().includes(searchValue.toLowerCase()) ||
      goal.description?.toLowerCase().includes(searchValue.toLowerCase());
    return matchesSearch;
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 bg-muted rounded animate-pulse" />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-muted" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-muted rounded w-2/3" />
                    <div className="h-3 bg-muted rounded w-1/3" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (goals.length === 0) {
    return (
      <Card>
        <CardContent className="text-center py-12">
          <Target className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">Aucun objectif</h3>
          <p className="text-muted-foreground">
            Créez votre premier objectif pour commencer
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <FilterBar
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        showPriorityFilter={false}
        showSearch={false}
        showViewToggle={false}
      />

      {/* Goals List */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={filteredGoals.map(g => g.id)} strategy={verticalListSortingStrategy}>
          <motion.div className="flex flex-col gap-3">
            <AnimatePresence mode="popLayout">
              {filteredGoals.map((goal) => (
                <SortableGoalCard
                  key={goal.id}
                  goal={goal}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  userId={user?.id}
                  isExpanded={expandedGoals.has(goal.id)}
                  onToggleExpanded={toggleExpanded}
                  onRefresh={onRefresh}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        </SortableContext>
      </DndContext>

      {/* Empty filtered state */}
      {filteredGoals.length === 0 && goals.length > 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-muted-foreground">
              Aucun objectif ne correspond à votre recherche.
            </p>
            <Button 
              variant="link" 
              onClick={() => setSearchValue('')}
            >
              Réinitialiser la recherche
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
