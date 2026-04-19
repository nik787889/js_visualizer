import { motion } from 'framer-motion';
import { useExecutionStore } from '../../store/execution-store';

const PHASES = [
    { key: 'call-stack', label: 'Call Stack', angle: -90, color: 'var(--color-callstack)' },
    { key: 'microtasks', label: 'Microtasks', angle: 0, color: 'var(--color-microtask)' },
    { key: 'render', label: 'Render', angle: 90, color: 'var(--color-accent-orange)' },
    { key: 'tasks', label: 'Tasks', angle: 180, color: 'var(--color-taskqueue)' },
] as const;

export function EventLoop() {
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);
    const snapshot = timeline[currentStepIndex];
    const currentPhase = snapshot?.eventLoopPhase ?? 'call-stack';

    const activeIdx = PHASES.findIndex(p => p.key === currentPhase);
    const radius = 42;
    const cx = 65;
    const cy = 65;

    const activePhase = PHASES[activeIdx] ?? PHASES[0];
    const dotAngle = activePhase.angle * Math.PI / 180;

    return (
        <div className="flex flex-col items-center justify-center h-full py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-accent-cyan mb-2">
                Event Loop
            </div>
            <svg width="130" height="130" viewBox="0 0 130 130">
                {/* Background circle */}
                <circle
                    cx={cx} cy={cy} r={radius}
                    fill="none"
                    stroke="var(--color-border)"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                />

                {/* Phase arcs */}
                {PHASES.map((phase, i) => {
                    const isActive = phase.key === currentPhase;
                    const startAngle = (i * 90 - 90) * Math.PI / 180;
                    const endAngle = ((i + 1) * 90 - 90) * Math.PI / 180;
                    const x1 = cx + radius * Math.cos(startAngle);
                    const y1 = cy + radius * Math.sin(startAngle);
                    const x2 = cx + radius * Math.cos(endAngle);
                    const y2 = cy + radius * Math.sin(endAngle);

                    return (
                        <path
                            key={phase.key}
                            d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`}
                            fill="none"
                            stroke={isActive ? phase.color : 'var(--color-border)'}
                            strokeWidth={isActive ? 3 : 1.5}
                            opacity={isActive ? 1 : 0.4}
                        />
                    );
                })}

                {/* Phase labels */}
                {PHASES.map((phase) => {
                    const angle = phase.angle * Math.PI / 180;
                    const labelR = radius + 18;
                    const x = cx + labelR * Math.cos(angle);
                    const y = cy + labelR * Math.sin(angle);
                    const isActive = phase.key === currentPhase;

                    return (
                        <text
                            key={phase.key}
                            x={x}
                            y={y}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize="8"
                            fontWeight={isActive ? 'bold' : 'normal'}
                            fill={isActive ? phase.color : 'var(--color-text-muted)'}
                        >
                            {phase.label}
                        </text>
                    );
                })}

                {/* Animated dot */}
                <motion.circle
                    r={5}
                    fill={activePhase.color}
                    animate={{
                        cx: cx + radius * Math.cos(dotAngle),
                        cy: cy + radius * Math.sin(dotAngle),
                    }}
                    transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                    style={{
                        filter: `drop-shadow(0 0 6px ${activePhase.color})`,
                    }}
                />

                {/* Center label */}
                <text
                    x={cx}
                    y={cy - 4}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="8"
                    fontWeight="bold"
                    fill="var(--color-accent-cyan)"
                >
                    EVENT
                </text>
                <text
                    x={cx}
                    y={cy + 6}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="8"
                    fontWeight="bold"
                    fill="var(--color-accent-cyan)"
                >
                    LOOP
                </text>
            </svg>
        </div>
    );
}
