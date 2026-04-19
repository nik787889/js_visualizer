import { motion, AnimatePresence } from 'framer-motion';
import { Braces } from 'lucide-react';
import { Panel } from '../shared/Panel';
import { useExecutionStore } from '../../store/execution-store';
import type { ExecutionContextInfo } from '../../engine/types';

function ContextCard({ ctx, isActive }: { ctx: ExecutionContextInfo; isActive: boolean }) {
    const vars = Object.entries(ctx.variables);
    const typeColor = ctx.type === 'global'
        ? 'text-accent-cyan'
        : ctx.type === 'function'
            ? 'text-accent-blue'
            : 'text-accent-purple';

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className={`px-2.5 py-2 rounded-lg border text-[11px] ${isActive
                    ? 'bg-bg-hover border-border-active'
                    : 'bg-bg-panel border-border'
                }`}
        >
            <div className="flex items-center gap-1.5 mb-1">
                <span className={`font-bold text-[10px] uppercase ${typeColor}`}>{ctx.type}</span>
                <span className="text-text-secondary font-mono">{ctx.name}</span>
            </div>
            {vars.length > 0 ? (
                <div className="space-y-0.5 ml-2">
                    {vars.map(([name, info]) => (
                        <div key={name} className="flex items-baseline gap-1.5 font-mono">
                            <span className="text-text-muted text-[9px]">{info.kind}</span>
                            <span className="text-accent-pink">{name}</span>
                            <span className="text-text-muted">=</span>
                            <span className="text-accent-green truncate max-w-[120px]">{info.value}</span>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="text-text-muted text-[10px] ml-2">No variables</div>
            )}
        </motion.div>
    );
}

export function ExecutionContext() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const snapshot = timeline[currentStepIndex];
    const contexts = snapshot?.executionContexts ?? [];

    return (
        <Panel
            title="Scope / Context"
            icon={<Braces size={13} />}
            color="var(--color-accent-pink)"
            badge={contexts.length || undefined}
        >
            <div className="flex flex-col gap-1.5 min-h-[60px]">
                <AnimatePresence mode="popLayout">
                    {contexts.length === 0 ? (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center justify-center py-6 text-text-muted text-[11px]"
                        >
                            No active context
                        </motion.div>
                    ) : (
                        contexts.map((ctx, i) => (
                            <ContextCard key={ctx.id} ctx={ctx} isActive={i === 0} />
                        ))
                    )}
                </AnimatePresence>
            </div>
        </Panel>
    );
}
