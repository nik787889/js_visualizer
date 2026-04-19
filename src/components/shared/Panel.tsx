import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

interface PanelProps {
    title: string;
    icon?: ReactNode;
    color?: string;
    children: ReactNode;
    className?: string;
    badge?: string | number;
}

export function Panel({ title, icon, color = 'var(--color-accent-blue)', children, className = '', badge }: PanelProps) {
    return (
        <motion.div
            layout
            className={`bg-bg-panel rounded-xl border border-border overflow-hidden flex flex-col ${className}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
        >
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border shrink-0">
                <div className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
                {icon && <span className="text-text-secondary" style={{ fontSize: '14px' }}>{icon}</span>}
                <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{title}</span>
                {badge !== undefined && (
                    <span
                        className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                        style={{ background: `color-mix(in srgb, ${color} 20%, transparent)`, color }}
                    >
                        {badge}
                    </span>
                )}
            </div>
            <div className="flex-1 overflow-auto p-2 min-h-0">
                {children}
            </div>
        </motion.div>
    );
}
