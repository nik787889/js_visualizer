import { motion, AnimatePresence } from 'framer-motion';
import { Layers } from 'lucide-react';
import { Panel } from '../shared/Panel';
import { useExecutionStore } from '../../store/execution-store';

export function CallStack() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const snapshot = timeline[currentStepIndex];
    const stack = snapshot?.callStack ?? [];

    return (
        <Panel
            title="Call Stack"
            icon={<Layers size={13} />}
            color="var(--color-callstack)"
            badge={stack.length || undefined}
        >
            <div className="flex flex-col-reverse gap-1.5 min-h-[60px]">
                <AnimatePresence mode="popLayout">
                    {stack.length === 0 ? (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center justify-center py-6 text-text-muted text-[11px]"
                        >
                            Empty
                        </motion.div>
                    ) : (
                        stack.map((frame, i) => (
                            <motion.div
                                key={frame.id}
                                layout
                                initial={{ opacity: 0, x: -20, scale: 0.95 }}
                                animate={{
                                    opacity: 1,
                                    x: 0,
                                    scale: 1,
                                    transition: { type: 'spring', stiffness: 500, damping: 30 },
                                }}
                                exit={{
                                    opacity: 0,
                                    x: 20,
                                    scale: 0.95,
                                    transition: { duration: 0.2 },
                                }}
                                className={`relative px-3 py-2 rounded-lg border text-xs font-mono transition-colors ${i === stack.length - 1
                                        ? 'bg-callstack/15 border-callstack/40 text-callstack'
                                        : 'bg-bg-hover border-border text-text-secondary'
                                    }`}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold truncate">{frame.name}()</span>
                                    <span className="text-[10px] text-text-muted ml-2">line {frame.line}</span>
                                </div>
                                {i === stack.length - 1 && (
                                    <motion.div
                                        layoutId="active-indicator"
                                        className="absolute left-0 top-0 bottom-0 w-0.5 bg-callstack rounded-l-lg"
                                    />
                                )}
                            </motion.div>
                        ))
                    )}
                </AnimatePresence>
            </div>
        </Panel>
    );
}
