import { useEffect, useRef } from 'react';
import {
    SkipBack,
    SkipForward,
    Play,
    Pause,
    RotateCcw,
    Gauge,
} from 'lucide-react';
import { useExecutionStore } from '../../store/execution-store';

const SPEEDS = [0.5, 1, 2, 3];

export function Controls() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const isPlaying = useExecutionStore(s => s.isPlaying);
    const playbackSpeed = useExecutionStore(s => s.playbackSpeed);
    const nextStep = useExecutionStore(s => s.nextStep);
    const prevStep = useExecutionStore(s => s.prevStep);
    const goToStep = useExecutionStore(s => s.goToStep);
    const togglePlay = useExecutionStore(s => s.togglePlay);
    const setSpeed = useExecutionStore(s => s.setSpeed);
    const reset = useExecutionStore(s => s.reset);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const hasTimeline = timeline.length > 0;
    const isAtEnd = currentStepIndex >= timeline.length - 1;
    const isAtStart = currentStepIndex === 0;
    const currentSnapshot = hasTimeline ? timeline[currentStepIndex] : null;

    // Auto-play
    useEffect(() => {
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }
        if (isPlaying && hasTimeline) {
            const delay = Math.max(100, 800 / playbackSpeed);
            intervalRef.current = setInterval(() => {
                nextStep();
            }, delay);
        }
        return () => {
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [isPlaying, playbackSpeed, hasTimeline, nextStep]);

    // Keyboard shortcuts
    useEffect(() => {
        function handleKey(e: KeyboardEvent) {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            // Don't capture keyboard when typing in CodeMirror
            const cm = (e.target as HTMLElement)?.closest('.cm-editor');
            if (cm) return;

            if (e.key === 'ArrowRight') { e.preventDefault(); nextStep(); }
            if (e.key === 'ArrowLeft') { e.preventDefault(); prevStep(); }
            if (e.key === ' ') { e.preventDefault(); togglePlay(); }
        }
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [nextStep, prevStep, togglePlay]);

    const phaseLabel = currentSnapshot?.phase === 'sync'
        ? 'Synchronous'
        : currentSnapshot?.phase === 'microtask-drain'
            ? 'Microtask'
            : currentSnapshot?.phase === 'task-pickup'
                ? 'Task'
                : currentSnapshot?.phase === 'event-loop-check'
                    ? 'Event Loop'
                    : '';

    const phaseColor = currentSnapshot?.phase === 'sync'
        ? 'text-accent-blue'
        : currentSnapshot?.phase === 'microtask-drain'
            ? 'text-accent-purple'
            : currentSnapshot?.phase === 'task-pickup'
                ? 'text-accent-green'
                : 'text-accent-cyan';

    return (
        <div className="bg-bg-secondary border-t border-border px-4 py-2 shrink-0">
            {/* Step description */}
            {currentSnapshot && (
                <div className="mb-2 px-3 py-1.5 bg-bg-panel rounded-lg border border-border">
                    <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold uppercase ${phaseColor}`}>{phaseLabel}</span>
                        <span className="text-xs text-text-primary">{currentSnapshot.description}</span>
                    </div>
                </div>
            )}

            <div className="flex items-center justify-between gap-4">
                {/* Playback controls */}
                <div className="flex items-center gap-1">
                    <button
                        onClick={reset}
                        disabled={!hasTimeline}
                        className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-hover disabled:opacity-30 transition-colors cursor-pointer"
                        title="Reset"
                    >
                        <RotateCcw size={14} />
                    </button>
                    <button
                        onClick={prevStep}
                        disabled={!hasTimeline || isAtStart}
                        className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-hover disabled:opacity-30 transition-colors cursor-pointer"
                        title="Previous step (Left Arrow)"
                    >
                        <SkipBack size={14} />
                    </button>
                    <button
                        onClick={togglePlay}
                        disabled={!hasTimeline}
                        className="p-2 rounded-lg text-white bg-accent-blue hover:bg-accent-blue/80 disabled:opacity-30 transition-colors mx-1 cursor-pointer"
                        title="Play/Pause (Space)"
                    >
                        {isPlaying ? <Pause size={14} /> : <Play size={14} fill="white" />}
                    </button>
                    <button
                        onClick={nextStep}
                        disabled={!hasTimeline || isAtEnd}
                        className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-hover disabled:opacity-30 transition-colors cursor-pointer"
                        title="Next step (Right Arrow)"
                    >
                        <SkipForward size={14} />
                    </button>
                </div>

                {/* Progress bar */}
                <div className="flex-1 flex items-center gap-3">
                    <span className="text-[10px] text-text-muted font-mono whitespace-nowrap">
                        {hasTimeline ? `${currentStepIndex + 1} / ${timeline.length}` : '-- / --'}
                    </span>
                    <input
                        type="range"
                        min={0}
                        max={Math.max(0, timeline.length - 1)}
                        value={currentStepIndex}
                        onChange={(e) => goToStep(Number(e.target.value))}
                        disabled={!hasTimeline}
                        className="flex-1 h-1 appearance-none bg-border rounded-full cursor-pointer disabled:opacity-30
              [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
              [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent-blue
              [&::-webkit-slider-thumb]:hover:bg-accent-blue/80 [&::-webkit-slider-thumb]:cursor-pointer"
                    />
                </div>

                {/* Speed control */}
                <div className="flex items-center gap-1.5">
                    <Gauge size={12} className="text-text-muted" />
                    {SPEEDS.map(s => (
                        <button
                            key={s}
                            onClick={() => setSpeed(s)}
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded transition-colors cursor-pointer ${playbackSpeed === s
                                    ? 'bg-accent-blue text-white'
                                    : 'text-text-muted hover:text-text-primary hover:bg-bg-hover'
                                }`}
                        >
                            {s}x
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
