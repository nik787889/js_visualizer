import { useState, useRef, useEffect } from 'react';
import { Play, ChevronDown, Zap } from 'lucide-react';
import { useExecutionStore } from '../../store/execution-store';
import { EXAMPLES } from '../../utils/examples';

export function Header() {
    const [showExamples, setShowExamples] = useState(false);
    const loadExample = useExecutionStore(s => s.loadExample);
    const run = useExecutionStore(s => s.run);
    const isRunning = useExecutionStore(s => s.isRunning);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClick(e: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setShowExamples(false);
            }
        }
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    return (
        <header className="flex items-center justify-between px-4 py-2.5 bg-bg-secondary border-b border-border shrink-0">
            <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-blue to-accent-purple flex items-center justify-center">
                        <Zap size={16} className="text-white" />
                    </div>
                    <div>
                        <h1 className="text-sm font-bold text-text-primary leading-none">JS Visualizer</h1>
                        <p className="text-[10px] text-text-muted leading-none mt-0.5">JavaScript Runtime Explorer</p>
                    </div>
                </div>
            </div>

            <div className="flex items-center gap-2">
                <div ref={dropdownRef} className="relative">
                    <button
                        onClick={() => setShowExamples(!showExamples)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-text-secondary bg-bg-panel border border-border rounded-lg hover:bg-bg-hover hover:text-text-primary transition-colors cursor-pointer"
                    >
                        Examples
                        <ChevronDown size={12} className={`transition-transform ${showExamples ? 'rotate-180' : ''}`} />
                    </button>
                    {showExamples && (
                        <div className="absolute right-0 top-full mt-1 w-56 bg-bg-panel border border-border rounded-lg shadow-2xl z-50 overflow-hidden">
                            {EXAMPLES.map((ex, i) => (
                                <button
                                    key={i}
                                    onClick={() => { loadExample(i); setShowExamples(false); }}
                                    className="w-full text-left px-3 py-2 hover:bg-bg-hover transition-colors cursor-pointer"
                                >
                                    <div className="text-xs font-medium text-text-primary">{ex.name}</div>
                                    <div className="text-[10px] text-text-muted">{ex.description}</div>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <button
                    onClick={run}
                    disabled={isRunning}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-accent-blue to-accent-purple rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                    <Play size={12} fill="white" />
                    {isRunning ? 'Running...' : 'Run'}
                </button>
            </div>
        </header>
    );
}
