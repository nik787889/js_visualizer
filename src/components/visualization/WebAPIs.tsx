import { motion, AnimatePresence } from 'framer-motion';
import { Globe } from 'lucide-react';
import { Panel } from '../shared/Panel';
import { useExecutionStore } from '../../store/execution-store';

export function WebAPIs() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const snapshot = timeline[currentStepIndex];
    const apis = snapshot?.webAPIs ?? [];

    return (
        <Panel
            title="Web APIs"
            icon={<Globe size={13} />}
            color="var(--color-webapi)"
            badge={apis.length || undefined}
        >
            <div className="flex flex-wrap gap-1.5 min-h-[60px]">
                <AnimatePresence mode="popLayout">
                    {apis.length === 0 ? (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center justify-center w-full py-6 text-text-muted text-[11px]"
                        >
                            No active APIs
                        </motion.div>
                    ) : (
                        apis.map(api => {
                            const progress = api.totalTicks > 0
                                ? ((api.totalTicks - api.remainingTicks) / api.totalTicks) * 100
                                : 0;
                            return (
                                <motion.div
                                    key={api.id}
                                    layout
                                    initial={{ opacity: 0, scale: 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.8 }}
                                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                                    className="flex-1 min-w-[120px] px-3 py-2 rounded-lg bg-webapi/10 border border-webapi/30"
                                >
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-[10px] font-bold text-webapi uppercase">{api.type}</span>
                                    </div>
                                    <div className="text-[11px] font-mono text-text-primary truncate mb-2">
                                        {api.callback}
                                    </div>
                                    <div className="w-full h-1 bg-bg-primary rounded-full overflow-hidden">
                                        <motion.div
                                            className="h-full bg-webapi rounded-full"
                                            initial={{ width: 0 }}
                                            animate={{ width: `${progress}%` }}
                                            transition={{ duration: 0.3 }}
                                        />
                                    </div>
                                </motion.div>
                            );
                        })
                    )}
                </AnimatePresence>
            </div>
        </Panel>
    );
}
