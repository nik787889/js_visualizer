import { motion, AnimatePresence } from 'framer-motion';
import { ListOrdered } from 'lucide-react';
import { Panel } from '../shared/Panel';
import { useExecutionStore } from '../../store/execution-store';

export function TaskQueue() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const snapshot = timeline[currentStepIndex];
    const queue = snapshot?.taskQueue ?? [];

    return (
        <Panel
            title="Task Queue"
            icon={<ListOrdered size={13} />}
            color="var(--color-taskqueue)"
            badge={queue.length || undefined}
        >
            <div className="flex flex-col gap-1.5 min-h-[40px]">
                <AnimatePresence mode="popLayout">
                    {queue.length === 0 ? (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center justify-center py-4 text-text-muted text-[11px]"
                        >
                            Empty
                        </motion.div>
                    ) : (
                        queue.map((entry, i) => (
                            <motion.div
                                key={entry.id}
                                layout
                                initial={{ opacity: 0, x: 30 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -30 }}
                                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                                className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono ${i === 0
                                        ? 'bg-taskqueue/15 border-taskqueue/40 text-taskqueue'
                                        : 'bg-bg-hover border-border text-text-secondary'
                                    }`}
                            >
                                <div className="truncate">{entry.label}</div>
                                <div className="text-[9px] text-text-muted truncate">{entry.source}</div>
                            </motion.div>
                        ))
                    )}
                </AnimatePresence>
            </div>
        </Panel>
    );
}
