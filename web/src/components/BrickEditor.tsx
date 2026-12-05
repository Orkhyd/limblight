import {
    closestCenter,
    DndContext,
    type DragEndEvent,
    KeyboardSensor,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import {
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { moveBrick, type ProfileBrick } from "../../../src/web/profileLayout";

// The profile's big bricks while arranging the page
// (docs/features/profiles.md): one bar each, dragged by its handle (mouse,
// finger or keyboard: Espace then ↑ ↓), and an eye to turn it off.

export interface BrickBar {
    readonly id: ProfileBrick;
    readonly label: string;
    readonly hint: string;
}

const Bar = ({
    bar,
    hidden,
    onToggle,
}: {
    bar: BrickBar;
    hidden: boolean;
    onToggle: () => void;
}) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        setActivatorNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: bar.id });
    return (
        <li
            ref={setNodeRef}
            className={`brick-bar${hidden ? " is-off" : ""}${isDragging ? " is-dragging" : ""}`}
            style={{
                transform: CSS.Translate.toString(transform),
                transition,
            }}
        >
            <button
                type="button"
                className="brick-bar__handle"
                ref={setActivatorNodeRef}
                aria-label={`Déplacer « ${bar.label} »`}
                {...attributes}
                {...listeners}
            >
                ⠿
            </button>
            <span className="brick-bar__text">
                <strong>{bar.label}</strong>
                <span className="mono muted">{bar.hint}</span>
            </span>
            <EyeToggle hidden={hidden} label={bar.label} onToggle={onToggle} />
        </li>
    );
};

export const EyeToggle = ({
    hidden,
    label,
    onToggle,
    className = "brick-eye",
}: {
    hidden: boolean;
    label: string;
    onToggle: () => void;
    className?: string;
}) => (
    <button
        type="button"
        className={`${className} mono`}
        aria-pressed={!hidden}
        title={hidden ? `Afficher « ${label} »` : `Masquer « ${label} »`}
        onClick={onToggle}
    >
        {hidden ? "Masqué" : "Affiché"}
    </button>
);

export const BrickEditor = ({
    bars,
    order,
    hidden,
    onOrder,
    onToggle,
}: {
    // the bricks that can show on this profile, any order
    bars: ReadonlyArray<BrickBar>;
    order: ReadonlyArray<ProfileBrick>;
    hidden: ReadonlyArray<string>;
    onOrder: (order: ReadonlyArray<ProfileBrick>) => void;
    onToggle: (id: ProfileBrick) => void;
}) => {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
        // a finger holds a moment first, so the page still scrolls
        useSensor(TouchSensor, {
            activationConstraint: { delay: 150, tolerance: 6 },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        }),
    );
    const byId = new Map(bars.map((b) => [b.id, b]));
    const shown = order.filter((id) => byId.has(id));
    const onDragEnd = (e: DragEndEvent) => {
        if (e.over && e.active.id !== e.over.id)
            onOrder(
                moveBrick(
                    order,
                    e.active.id as ProfileBrick,
                    e.over.id as ProfileBrick,
                ),
            );
    };
    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
        >
            <SortableContext
                items={shown}
                strategy={verticalListSortingStrategy}
            >
                <ol className="brick-bars">
                    {shown.map((id) => {
                        const bar = byId.get(id);
                        return bar ? (
                            <Bar
                                key={id}
                                bar={bar}
                                hidden={hidden.includes(id)}
                                onToggle={() => onToggle(id)}
                            />
                        ) : null;
                    })}
                </ol>
            </SortableContext>
        </DndContext>
    );
};
