import { create } from 'zustand';
import type { ExecutionSnapshot } from '../engine/types';
import { runInterpreter } from '../engine/interpreter';
import { EXAMPLES } from '../utils/examples';

interface ExecutionState {
    code: string;
    timeline: ExecutionSnapshot[];
    currentStepIndex: number;
    isPlaying: boolean;
    playbackSpeed: number;
    error: string | null;
    isRunning: boolean;

    setCode: (code: string) => void;
    run: () => void;
    reset: () => void;
    nextStep: () => void;
    prevStep: () => void;
    goToStep: (step: number) => void;
    play: () => void;
    pause: () => void;
    togglePlay: () => void;
    setSpeed: (speed: number) => void;
    loadExample: (index: number) => void;
}

export const useExecutionStore = create<ExecutionState>((set, get) => ({
    code: EXAMPLES[0].code,
    timeline: [],
    currentStepIndex: 0,
    isPlaying: false,
    playbackSpeed: 1,
    error: null,
    isRunning: false,

    setCode: (code) => set({ code, timeline: [], currentStepIndex: 0, error: null, isPlaying: false }),

    run: () => {
        const { code } = get();
        set({ isRunning: true, isPlaying: false, error: null });
        try {
            const { timeline, error } = runInterpreter(code);
            set({
                timeline,
                currentStepIndex: 0,
                error,
                isRunning: false,
            });
        } catch (e) {
            set({
                error: e instanceof Error ? e.message : String(e),
                isRunning: false,
                timeline: [],
            });
        }
    },

    reset: () => set({ timeline: [], currentStepIndex: 0, isPlaying: false, error: null }),

    nextStep: () => {
        const { currentStepIndex, timeline } = get();
        if (currentStepIndex < timeline.length - 1) {
            set({ currentStepIndex: currentStepIndex + 1 });
        } else {
            set({ isPlaying: false });
        }
    },

    prevStep: () => {
        const { currentStepIndex } = get();
        if (currentStepIndex > 0) {
            set({ currentStepIndex: currentStepIndex - 1 });
        }
    },

    goToStep: (step) => {
        const { timeline } = get();
        if (step >= 0 && step < timeline.length) {
            set({ currentStepIndex: step });
        }
    },

    play: () => set({ isPlaying: true }),
    pause: () => set({ isPlaying: false }),
    togglePlay: () => {
        const { isPlaying, currentStepIndex, timeline } = get();
        if (!isPlaying && currentStepIndex >= timeline.length - 1) {
            set({ currentStepIndex: 0, isPlaying: true });
        } else {
            set({ isPlaying: !isPlaying });
        }
    },

    setSpeed: (speed) => set({ playbackSpeed: speed }),

    loadExample: (index) => {
        const example = EXAMPLES[index];
        if (example) {
            set({
                code: example.code,
                timeline: [],
                currentStepIndex: 0,
                error: null,
                isPlaying: false,
            });
        }
    },
}));
