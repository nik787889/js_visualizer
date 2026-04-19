export interface StackFrame {
    id: string;
    name: string;
    line: number;
    col?: number;
    status: 'entering' | 'active' | 'exiting';
}

export interface VariableInfo {
    value: string;
    kind: 'var' | 'let' | 'const' | 'param';
}

export interface ExecutionContextInfo {
    id: string;
    type: 'global' | 'function' | 'block';
    name: string;
    variables: Record<string, VariableInfo>;
    parentId: string | null;
}

export interface WebAPIEntry {
    id: string;
    type: 'setTimeout' | 'setInterval' | 'fetch' | 'queueMicrotask';
    label: string;
    remainingTicks: number;
    totalTicks: number;
    callback: string;
}

export interface QueueEntry {
    id: string;
    label: string;
    source: string;
    status: 'waiting' | 'executing';
}

export interface ConsoleEntry {
    type: 'log' | 'warn' | 'error';
    args: string[];
}

export interface ExecutionSnapshot {
    step: number;
    phase: 'sync' | 'microtask-drain' | 'task-pickup' | 'event-loop-check';
    callStack: StackFrame[];
    executionContexts: ExecutionContextInfo[];
    webAPIs: WebAPIEntry[];
    taskQueue: QueueEntry[];
    microtaskQueue: QueueEntry[];
    currentLine: number;
    eventLoopPhase: 'call-stack' | 'microtasks' | 'render' | 'tasks';
    consoleOutput: ConsoleEntry[];
    description: string;
}

export interface InterpreterError {
    message: string;
    line?: number;
    col?: number;
}
