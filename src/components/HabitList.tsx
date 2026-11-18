import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Target, Calendar, CheckCircle2 } from "lucide-react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { motion, AnimatePresence } from "framer-motion";
import { Habit } from "@/types";
import { ItemCard, FilterBar, ViewMode } from "@/components/shared/ItemCard";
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
import { normalizeDaysOfWeek } from '@/lib/habit-progress';

export interface HabitListItem extends Habit {
  linked_goal_id?: string | null;
  sort_order?: number | null;
  lastCompletion?: string;
  periodCount: number;
  scheduled: boolean;
}

interface HabitListProps {
  habits: HabitListItem[];
  loading?: boolean;
  onEdit: (habit: HabitListItem) => void;
  onDelete: (id: string) => void;
  onComplete: (id: string, isCompleted: boolean) => void;
  onArchive?: (id: string, isArchived: boolean) => void;
  onReorder?: (habits: HabitListItem[]) => void;
  showArchived?: boolean;
  isViewingToday: boolean;
  selectedWeekday: number;
}

interface SortableHabitCardProps {
  habit: HabitListItem;
  onEdit: (habit: HabitListItem) => void;
  onDelete: (id: string) => void;
  onComplete: (id: string, isCompleted: boolean) => void;
  onArchive?: (id: string, isArchived: boolean) => void;
  showArchived: boolean;
  selectedWeekday: number;
}

function DaysIndicator({ daysOfWeek, selectedWeekday }: { daysOfWeek?: number[]; selectedWeekday: number }) {
  const days = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const normalizedDays = normalizeDaysOfWeek(daysOfWeek);
  
  if (!normalizedDays || normalizedDays.length === 7) {
    return null;
  }

  return (
    <div className="flex items-center gap-0.5 mt-2">
      {days.map((day, index) => {
        const isActive = normalizedDays.includes(index);
        const isSelected = index === selectedWeekday;
        return (
          <div
            key={index}
            className={`
              w-5 h-5 rounded-full text-[10px] font-medium flex items-center justify-center
              ${isActive 
                ? isSelected
                  ? 'bg-primary text-primary-foreground' 
                  : 'bg-muted-foreground/20 text-muted-foreground'
                : 'text-muted-foreground/30'
              }
            `}
          >
            {day}
          </div>
        );
      })}
    </div>
  );
}

const SortableHabitCard = React.forwardRef<HTMLDivElement, SortableHabitCardProps>(function SortableHabitCard({ habit, onEdit, onDelete, onComplete, onArchive, showArchived, selectedWeekday }, ref) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: habit.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={(node) => {
        setNodeRef(node);

        if (!ref) return;
        if (typeof ref === 'function') {
          ref(node);
          return;
        }

        ref.current = node;
      }}
      style={style}
    >
      <ItemCard
        type="habit"
        data={habit}
        variant="standard"
        onComplete={habit.scheduled || habit.is_completed_today
          ? () => onComplete(habit.id, habit.is_completed_today || false)
          : undefined}
        onEdit={() => onEdit(habit)}
        onDelete={() => onDelete(habit.id)}
        onArchive={onArchive ? () => onArchive(habit.id, showArchived) : undefined}
        isArchived={showArchived}
        isDragging={isDragging}
        dragHandleProps={{ listeners, attributes }}
      >
        {/* Additional habit info */}
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            <div className="flex items-center gap-1">
              <Target className="h-3 w-3" />
              <span>
                {habit.periodCount}/{habit.target}{" "}
                {habit.frequency === "weekly" ? "cette semaine" : habit.frequency === "monthly" ? "ce mois" : "ce jour"}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3" />
              <span>{habit.total_completions ?? 0} au total</span>
            </div>
            {habit.lastCompletion && (
              <div className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                <span>Dernière validation le {format(parseISO(habit.lastCompletion), 'dd/MM', { locale: fr })}</span>
              </div>
            )}
          </div>
          <DaysIndicator daysOfWeek={habit.days_of_week} selectedWeekday={selectedWeekday} />
        </div>
      </ItemCard>
    </div>
  );
});

export default function HabitList({
  habits,
  loading,
  onEdit,
  onDelete,
  onComplete,
  onArchive,
  onReorder,
  showArchived = false,
  isViewingToday,
  selectedWeekday,
}: HabitListProps) {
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

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (over && active.id !== over.id) {
      const oldIndex = habits.findIndex((h) => h.id === active.id);
      const newIndex = habits.findIndex((h) => h.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return;
      const newHabits = arrayMove(habits, oldIndex, newIndex);
      onReorder?.(newHabits);
    }
  };


  const filteredHabits = habits.filter(habit => {
    const matchesSearch = habit.title.toLowerCase().includes(searchValue.toLowerCase()) ||
      habit.description?.toLowerCase().includes(searchValue.toLowerCase());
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
                  <div className="w-8 h-8 rounded-full bg-muted" />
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

  if (habits.length === 0) {
    return (
      <Card>
        <CardContent className="text-center py-12">
          <Target className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">Aucune habitude</h3>
          <p className="text-muted-foreground">
            Commencez par créer votre première habitude !
          </p>
        </CardContent>
      </Card>
    );
  }

  const dueHabits = habits.filter((habit) => habit.scheduled || habit.is_completed_today);
  const allCompleted = dueHabits.length > 0 && dueHabits.every(habit => habit.is_completed_today);

  return (
    <div className="space-y-4">
      {/* Celebration banner */}
      <AnimatePresence>
        {allCompleted && !showArchived && isViewingToday && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
          >
            <Card className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-green-200 dark:border-green-800">
              <CardContent className="p-4 text-center">
                <div className="flex flex-col items-center gap-2">
                  <span className="text-4xl">🎉</span>
                  <h3 className="text-lg font-semibold text-green-800 dark:text-green-200">
                    Félicitations !
                  </h3>
                  <p className="text-sm text-green-700 dark:text-green-300">
                    Vous avez complété toutes vos habitudes du jour !
                  </p>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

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
        
      {/* Habits List */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={filteredHabits.map(h => h.id)} strategy={verticalListSortingStrategy}>
          <motion.div layout className="flex flex-col gap-3">
            <AnimatePresence mode="popLayout">
              {filteredHabits.map((habit) => (
                <SortableHabitCard
                  key={habit.id}
                  habit={habit}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onComplete={onComplete}
                  onArchive={onArchive}
                  showArchived={showArchived}
                  selectedWeekday={selectedWeekday}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        </SortableContext>
      </DndContext>

      {/* Empty filtered state */}
      {filteredHabits.length === 0 && habits.length > 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-muted-foreground">
              Aucune habitude ne correspond à votre recherche.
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
}
