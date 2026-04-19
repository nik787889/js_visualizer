import { motion, AnimatePresence } from 'framer-motion';
import { Terminal } from 'lucide-react';
import { Panel } from '../shared/Panel';
import { useExecutionStore } from '../../store/execution-store';

export function ConsoleOutput() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const snapshot = timeline[currentStepIndex];
    const entries = snapshot?.consoleOutput ?? [];

    return (
        <Panel
            title="Console"
            icon={<Terminal size={13} />}
            color="var(--color-accent-green)"
            badge={entries.length || undefined}
        >
            <div className="font-mono text-[11px] min-h-[40px] space-y-0.5">
                <AnimatePresence mode="popLayout">
                    {entries.length === 0 ? (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center justify-center py-4 text-text-muted text-[11px]"
                        >
                            No output yet
                        </motion.div>
                    ) : (
                        entries.map((entry, i) => (
                            <motion.div
                                key={`${i}-${entry.args.join('')}`}
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0 }}
                                className={`flex items-start gap-2 px-2 py-1 rounded ${entry.type === 'error'
                                        ? 'text-accent-red bg-accent-red/5'
                                        : entry.type === 'warn'
                                            ? 'text-accent-orange bg-accent-orange/5'
                                            : 'text-text-primary'
                                    }`}
                            >
                                <span className="text-text-muted select-none">&gt;</span>
                                <span>{entry.args.join(' ')}</span>
                            </motion.div>
                        ))
                    )}
                </AnimatePresence>
            </div>
        </Panel>
    );
}
