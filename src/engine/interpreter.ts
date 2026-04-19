import type { Node } from 'acorn';
import type {
    ExecutionSnapshot,
    StackFrame,
    WebAPIEntry,
    QueueEntry,
    ConsoleEntry,
} from './types';
import { Environment, resetEnvCounter, stringifyValue } from './environment';
import { parseCode } from './parser';

const MAX_STEPS = 10000;

interface PendingCallback {
    id: string;
    label: string;
    source: string;
    fn: (...args: unknown[]) => unknown;
    args: unknown[];
    type: 'task' | 'microtask';
}

interface TimerEntry {
    id: string;
    type: 'setTimeout' | 'setInterval' | 'fetch';
    label: string;
    callback: string;
    fn: (...args: unknown[]) => unknown;
    delay: number;
    remaining: number;
    totalTicks: number;
    interval: boolean;
}

interface InternalPromise {
    __type: 'promise';
    __id: string;
    __state: 'pending' | 'fulfilled' | 'rejected';
    __value: unknown;
    __thenCbs: Array<{ onFulfilled?: unknown; onRejected?: unknown; resolve: (v: unknown) => void; reject: (v: unknown) => void }>;
}

type AnyNode = Node & Record<string, unknown>;

class ReturnSignal {
    value: unknown;
    constructor(value: unknown) { this.value = value; }
}
class BreakSignal { }
class ContinueSignal { }

let idCounter = 0;
function uid(prefix: string): string {
    return `${prefix}_${idCounter++}`;
}

export function runInterpreter(source: string): { timeline: ExecutionSnapshot[]; error: string | null } {
    const { ast, error } = parseCode(source);
    if (error || !ast) return { timeline: [], error: error || 'Unknown parse error' };

    idCounter = 0;
    resetEnvCounter();

    const timeline: ExecutionSnapshot[] = [];
    const callStack: StackFrame[] = [];
    const webAPIs: TimerEntry[] = [];
    const taskQueue: PendingCallback[] = [];
    const microtaskQueue: PendingCallback[] = [];
    const consoleOutput: ConsoleEntry[] = [];
    let currentLine = 1;
    let eventLoopPhase: ExecutionSnapshot['eventLoopPhase'] = 'call-stack';
    let stepCount = 0;

    function cloneStack(): StackFrame[] {
        return callStack.map(f => ({ ...f }));
    }

    function cloneWebAPIs(): WebAPIEntry[] {
        return webAPIs.map(t => ({
            id: t.id,
            type: t.type,
            label: t.label,
            remainingTicks: t.remaining,
            totalTicks: t.totalTicks,
            callback: t.callback,
        }));
    }

    function cloneQueue(q: PendingCallback[]): QueueEntry[] {
        return q.map(e => ({
            id: e.id,
            label: e.label,
            source: e.source,
            status: e.type === 'task' ? 'waiting' : 'waiting',
        }));
    }

    function snapshot(
        description: string,
        phase: ExecutionSnapshot['phase'],
        env: Environment,
        line?: number,
    ): void {
        if (stepCount >= MAX_STEPS) throw new Error('Maximum step limit reached (possible infinite loop)');
        if (line !== undefined) currentLine = line;
        timeline.push({
            step: stepCount++,
            phase,
            callStack: cloneStack(),
            executionContexts: env.getChain(),
            webAPIs: cloneWebAPIs(),
            taskQueue: cloneQueue(taskQueue),
            microtaskQueue: cloneQueue(microtaskQueue),
            currentLine,
            eventLoopPhase,
            consoleOutput: [...consoleOutput],
            description,
        });
    }

    function getLine(node: AnyNode): number {
        return (node.loc as { start: { line: number } })?.start?.line ?? currentLine;
    }

    // ---- Promise Support ----
    let promiseIdCounter = 0;
    function createPromise(): InternalPromise {
        return {
            __type: 'promise',
            __id: `promise_${promiseIdCounter++}`,
            __state: 'pending',
            __value: undefined,
            __thenCbs: [],
        };
    }

    function resolvePromise(p: InternalPromise, value: unknown): void {
        if (p.__state !== 'pending') return;
        if (isPromise(value)) {
            (value as InternalPromise).__thenCbs.push({
                onFulfilled: (v: unknown) => resolvePromise(p, v),
                onRejected: (e: unknown) => rejectPromise(p, e),
                resolve: () => { },
                reject: () => { },
            });
            return;
        }
        p.__state = 'fulfilled';
        p.__value = value;
        for (const cb of p.__thenCbs) {
            if (cb.onFulfilled) {
                const fn = cb.onFulfilled as (v: unknown) => unknown;
                const resolve = cb.resolve;
                const reject = cb.reject;
                microtaskQueue.push({
                    id: uid('mt'),
                    label: `.then(${getFnName(fn)})`,
                    source: `Promise`,
                    fn: () => {
                        try {
                            const result = fn(value);
                            resolve(result);
                        } catch (e) {
                            reject(e);
                        }
                    },
                    args: [],
                    type: 'microtask',
                });
            }
        }
    }

    function rejectPromise(p: InternalPromise, reason: unknown): void {
        if (p.__state !== 'pending') return;
        p.__state = 'rejected';
        p.__value = reason;
        for (const cb of p.__thenCbs) {
            if (cb.onRejected) {
                const fn = cb.onRejected as (v: unknown) => unknown;
                const resolve = cb.resolve;
                const reject = cb.reject;
                microtaskQueue.push({
                    id: uid('mt'),
                    label: `.catch(${getFnName(fn)})`,
                    source: `Promise`,
                    fn: () => {
                        try {
                            const result = fn(reason);
                            resolve(result);
                        } catch (e) {
                            reject(e);
                        }
                    },
                    args: [],
                    type: 'microtask',
                });
            }
        }
    }

    function isPromise(v: unknown): boolean {
        return v !== null && typeof v === 'object' && (v as InternalPromise).__type === 'promise';
    }

    function getFnName(fn: unknown): string {
        if (typeof fn === 'function' && fn.name) return fn.name;
        return 'callback';
    }

    // ---- Built-in globals ----
    function setupGlobals(env: Environment): void {
        // console
        const consoleMock = {
            log: (...args: unknown[]) => {
                consoleOutput.push({ type: 'log', args: args.map(a => stringifyValue(a)) });
            },
            warn: (...args: unknown[]) => {
                consoleOutput.push({ type: 'warn', args: args.map(a => stringifyValue(a)) });
            },
            error: (...args: unknown[]) => {
                consoleOutput.push({ type: 'error', args: args.map(a => stringifyValue(a)) });
            },
        };
        env.define('console', consoleMock, 'const');

        // setTimeout
        env.define('setTimeout', (fn: unknown, delay: unknown) => {
            const d = typeof delay === 'number' ? delay : 0;
            const ticks = Math.max(1, Math.ceil(d / 100));
            const name = typeof fn === 'function' && fn.name ? fn.name : 'callback';
            const timer: TimerEntry = {
                id: uid('timer'),
                type: 'setTimeout',
                label: `setTimeout(${name}, ${d}ms)`,
                callback: name,
                fn: fn as (...args: unknown[]) => unknown,
                delay: d,
                remaining: ticks,
                totalTicks: ticks,
                interval: false,
            };
            webAPIs.push(timer);
            return timer.id;
        }, 'const');

        // setInterval
        env.define('setInterval', (fn: unknown, delay: unknown) => {
            const d = typeof delay === 'number' ? delay : 0;
            const ticks = Math.max(1, Math.ceil(d / 100));
            const name = typeof fn === 'function' && fn.name ? fn.name : 'callback';
            const timer: TimerEntry = {
                id: uid('timer'),
                type: 'setInterval',
                label: `setInterval(${name}, ${d}ms)`,
                callback: name,
                fn: fn as (...args: unknown[]) => unknown,
                delay: d,
                remaining: ticks,
                totalTicks: ticks,
                interval: true,
            };
            webAPIs.push(timer);
            return timer.id;
        }, 'const');

        // clearTimeout / clearInterval
        env.define('clearTimeout', (id: unknown) => {
            const idx = webAPIs.findIndex(t => t.id === id);
            if (idx !== -1) webAPIs.splice(idx, 1);
        }, 'const');
        env.define('clearInterval', (id: unknown) => {
            const idx = webAPIs.findIndex(t => t.id === id);
            if (idx !== -1) webAPIs.splice(idx, 1);
        }, 'const');

        // queueMicrotask
        env.define('queueMicrotask', (fn: unknown) => {
            const name = typeof fn === 'function' && fn.name ? fn.name : 'callback';
            microtaskQueue.push({
                id: uid('mt'),
                label: `queueMicrotask(${name})`,
                source: 'queueMicrotask',
                fn: fn as (...args: unknown[]) => unknown,
                args: [],
                type: 'microtask',
            });
        }, 'const');

        // Promise
        const PromiseConstructor = function PromiseCtor(executor: unknown) {
            const p = createPromise();
            if (typeof executor === 'function') {
                try {
                    executor(
                        (value: unknown) => resolvePromise(p, value),
                        (reason: unknown) => rejectPromise(p, reason),
                    );
                } catch (e) {
                    rejectPromise(p, e);
                }
            }
            return p;
        };

        (PromiseConstructor as unknown as Record<string, unknown>).resolve = (value: unknown) => {
            const p = createPromise();
            resolvePromise(p, value);
            return p;
        };
        (PromiseConstructor as unknown as Record<string, unknown>).reject = (reason: unknown) => {
            const p = createPromise();
            rejectPromise(p, reason);
            return p;
        };

        env.define('Promise', PromiseConstructor, 'const');

        // fetch mock
        env.define('fetch', (url: unknown) => {
            const p = createPromise();
            const name = typeof url === 'string' ? url : 'resource';
            const ticks = 3;
            const timer: TimerEntry = {
                id: uid('fetch'),
                type: 'fetch',
                label: `fetch("${name}")`,
                callback: `fetch response`,
                fn: () => {
                    resolvePromise(p, { status: 200, json: () => ({ data: 'mock' }) });
                },
                delay: 300,
                remaining: ticks,
                totalTicks: ticks,
                interval: false,
            };
            webAPIs.push(timer);
            return p;
        }, 'const');

        // Basic built-ins
        env.define('undefined', undefined, 'const');
        env.define('null', null, 'const');
        env.define('NaN', NaN, 'const');
        env.define('Infinity', Infinity, 'const');
        env.define('Math', Math, 'const');
        env.define('parseInt', parseInt, 'const');
        env.define('parseFloat', parseFloat, 'const');
        env.define('isNaN', isNaN, 'const');
        env.define('isFinite', isFinite, 'const');
        env.define('JSON', JSON, 'const');
        env.define('Array', Array, 'const');
        env.define('Object', Object, 'const');
        env.define('String', String, 'const');
        env.define('Number', Number, 'const');
        env.define('Boolean', Boolean, 'const');
        env.define('Error', Error, 'const');
        env.define('TypeError', TypeError, 'const');
        env.define('RangeError', RangeError, 'const');
    }

    // ---- AST Evaluator ----
    function evaluate(node: AnyNode, env: Environment): unknown {
        if (stepCount >= MAX_STEPS) throw new Error('Maximum step limit reached');

        switch (node.type) {
            case 'Program': {
                let result: unknown;
                const body = node.body as AnyNode[];
                // Hoist function declarations
                for (const stmt of body) {
                    if (stmt.type === 'FunctionDeclaration') {
                        const name = (stmt.id as AnyNode).name as string;
                        const fn = createFunction(stmt, env);
                        env.define(name, fn, 'var');
                    }
                }
                for (const stmt of body) {
                    result = evaluate(stmt, env);
                    if (result instanceof ReturnSignal) return result;
                }
                return result;
            }

            case 'ExpressionStatement': {
                const line = getLine(node);
                const exprNode = node.expression as AnyNode;
                snapshot(`Executing expression at line ${line}`, 'sync', env, line);
                return evaluate(exprNode, env);
            }

            case 'VariableDeclaration': {
                const kind = node.kind as 'var' | 'let' | 'const';
                const decls = node.declarations as AnyNode[];
                for (const decl of decls) {
                    const name = ((decl.id as AnyNode).name ?? 'unknown') as string;
                    const line = getLine(node);
                    let value: unknown = undefined;
                    if (decl.init) {
                        value = evaluate(decl.init as AnyNode, env);
                    }
                    env.define(name, value, kind);
                    snapshot(
                        `Declare ${kind} ${name} = ${stringifyValue(value)}`,
                        'sync', env, line,
                    );
                }
                return undefined;
            }

            case 'FunctionDeclaration': {
                // Already hoisted in Program handler
                return undefined;
            }

            case 'FunctionExpression':
            case 'ArrowFunctionExpression': {
                return createFunction(node, env);
            }

            case 'ReturnStatement': {
                const line = getLine(node);
                let value: unknown = undefined;
                if (node.argument) {
                    value = evaluate(node.argument as AnyNode, env);
                }
                snapshot(`Return ${stringifyValue(value)}`, 'sync', env, line);
                return new ReturnSignal(value);
            }

            case 'CallExpression': {
                return evaluateCallExpression(node, env);
            }

            case 'NewExpression': {
                return evaluateNewExpression(node, env);
            }

            case 'MemberExpression': {
                const { obj, prop } = evaluateMemberParts(node, env);
                if (obj === null || obj === undefined) {
                    throw new Error(`Cannot read properties of ${stringifyValue(obj)}`);
                }
                return (obj as Record<string, unknown>)[prop as string];
            }

            case 'AssignmentExpression': {
                return evaluateAssignment(node, env);
            }

            case 'UpdateExpression': {
                const argNode = node.argument as AnyNode;
                const name = argNode.name as string;
                const oldVal = env.get(name) as number;
                const op = node.operator as string;
                const newVal = op === '++' ? oldVal + 1 : oldVal - 1;
                env.set(name, newVal);
                return node.prefix ? newVal : oldVal;
            }

            case 'BinaryExpression': {
                const left = evaluate(node.left as AnyNode, env);
                const right = evaluate(node.right as AnyNode, env);
                return evalBinaryOp(node.operator as string, left, right);
            }

            case 'LogicalExpression': {
                const left = evaluate(node.left as AnyNode, env);
                const op = node.operator as string;
                if (op === '&&') return left ? evaluate(node.right as AnyNode, env) : left;
                if (op === '||') return left ? left : evaluate(node.right as AnyNode, env);
                if (op === '??') return (left !== null && left !== undefined) ? left : evaluate(node.right as AnyNode, env);
                return left;
            }

            case 'UnaryExpression': {
                const arg = evaluate(node.argument as AnyNode, env);
                return evalUnaryOp(node.operator as string, arg, node.argument as AnyNode, env);
            }

            case 'ConditionalExpression': {
                const test = evaluate(node.test as AnyNode, env);
                return test
                    ? evaluate(node.consequent as AnyNode, env)
                    : evaluate(node.alternate as AnyNode, env);
            }

            case 'Identifier': {
                const name = node.name as string;
                return env.get(name);
            }

            case 'Literal': {
                return node.value;
            }

            case 'TemplateLiteral': {
                const quasis = node.quasis as AnyNode[];
                const exprs = node.expressions as AnyNode[];
                let result = '';
                for (let i = 0; i < quasis.length; i++) {
                    result += (quasis[i].value as { cooked: string }).cooked;
                    if (i < exprs.length) {
                        result += String(evaluate(exprs[i], env));
                    }
                }
                return result;
            }

            case 'ArrayExpression': {
                const elements = node.elements as AnyNode[];
                return elements.map(el => {
                    if (!el) return undefined;
                    if (el.type === 'SpreadElement') {
                        return evaluate(el.argument as AnyNode, env);
                    }
                    return evaluate(el, env);
                });
            }

            case 'ObjectExpression': {
                const obj: Record<string, unknown> = {};
                const props = node.properties as AnyNode[];
                for (const prop of props) {
                    if (prop.type === 'SpreadElement') {
                        Object.assign(obj, evaluate(prop.argument as AnyNode, env));
                    } else {
                        const key = prop.computed
                            ? evaluate(prop.key as AnyNode, env)
                            : (prop.key as AnyNode).type === 'Identifier'
                                ? (prop.key as AnyNode).name
                                : (prop.key as AnyNode).value;
                        const value = evaluate(prop.value as AnyNode, env);
                        obj[key as string] = value;
                    }
                }
                return obj;
            }

            case 'IfStatement': {
                const line = getLine(node);
                const test = evaluate(node.test as AnyNode, env);
                snapshot(`if (${stringifyValue(test)}) => ${test ? 'true' : 'false'}`, 'sync', env, line);
                if (test) {
                    return evaluate(node.consequent as AnyNode, env);
                } else if (node.alternate) {
                    return evaluate(node.alternate as AnyNode, env);
                }
                return undefined;
            }

            case 'BlockStatement': {
                const blockEnv = new Environment('block', 'block', env);
                let result: unknown;
                const body = node.body as AnyNode[];
                for (const stmt of body) {
                    result = evaluate(stmt, blockEnv);
                    if (result instanceof ReturnSignal || result instanceof BreakSignal || result instanceof ContinueSignal) {
                        return result;
                    }
                }
                return result;
            }

            case 'WhileStatement': {
                const line = getLine(node);
                let iteration = 0;
                while (true) {
                    const test = evaluate(node.test as AnyNode, env);
                    snapshot(`while loop check: ${stringifyValue(test)}`, 'sync', env, line);
                    if (!test) break;
                    const result = evaluate(node.body as AnyNode, env);
                    if (result instanceof BreakSignal) break;
                    if (result instanceof ReturnSignal) return result;
                    iteration++;
                    if (iteration > 1000) throw new Error('Loop iteration limit exceeded');
                }
                return undefined;
            }

            case 'DoWhileStatement': {
                const line = getLine(node);
                let iteration = 0;
                do {
                    const result = evaluate(node.body as AnyNode, env);
                    if (result instanceof BreakSignal) break;
                    if (result instanceof ReturnSignal) return result;
                    const test = evaluate(node.test as AnyNode, env);
                    snapshot(`do...while check: ${stringifyValue(test)}`, 'sync', env, line);
                    if (!test) break;
                    iteration++;
                    if (iteration > 1000) throw new Error('Loop iteration limit exceeded');
                    // eslint-disable-next-line no-constant-condition
                } while (true);
                return undefined;
            }

            case 'ForStatement': {
                const line = getLine(node);
                const forEnv = new Environment('block', 'for', env);
                if (node.init) {
                    evaluate(node.init as AnyNode, forEnv);
                }
                let iteration = 0;
                while (true) {
                    if (node.test) {
                        const test = evaluate(node.test as AnyNode, forEnv);
                        snapshot(`for loop check: ${stringifyValue(test)}`, 'sync', forEnv, line);
                        if (!test) break;
                    }
                    const result = evaluate(node.body as AnyNode, forEnv);
                    if (result instanceof BreakSignal) break;
                    if (result instanceof ReturnSignal) return result;
                    if (node.update) {
                        evaluate(node.update as AnyNode, forEnv);
                    }
                    iteration++;
                    if (iteration > 1000) throw new Error('Loop iteration limit exceeded');
                }
                return undefined;
            }

            case 'ForOfStatement': {
                const line = getLine(node);
                const iterable = evaluate(node.right as AnyNode, env) as unknown[];
                if (!iterable || typeof iterable[Symbol.iterator] !== 'function') {
                    throw new Error('Value is not iterable');
                }
                for (const item of iterable) {
                    const loopEnv = new Environment('block', 'for...of', env);
                    const left = node.left as AnyNode;
                    if (left.type === 'VariableDeclaration') {
                        const decl = (left.declarations as AnyNode[])[0];
                        const name = (decl.id as AnyNode).name as string;
                        loopEnv.define(name, item, left.kind as 'let' | 'const' | 'var');
                    }
                    snapshot(`for...of: ${stringifyValue(item)}`, 'sync', loopEnv, line);
                    const result = evaluate(node.body as AnyNode, loopEnv);
                    if (result instanceof BreakSignal) break;
                    if (result instanceof ReturnSignal) return result;
                }
                return undefined;
            }

            case 'ForInStatement': {
                const line = getLine(node);
                const obj = evaluate(node.right as AnyNode, env) as Record<string, unknown>;
                for (const key in obj) {
                    const loopEnv = new Environment('block', 'for...in', env);
                    const left = node.left as AnyNode;
                    if (left.type === 'VariableDeclaration') {
                        const decl = (left.declarations as AnyNode[])[0];
                        const name = (decl.id as AnyNode).name as string;
                        loopEnv.define(name, key, left.kind as 'let' | 'const' | 'var');
                    }
                    snapshot(`for...in: "${key}"`, 'sync', loopEnv, line);
                    const result = evaluate(node.body as AnyNode, loopEnv);
                    if (result instanceof BreakSignal) break;
                    if (result instanceof ReturnSignal) return result;
                }
                return undefined;
            }

            case 'SwitchStatement': {
                const disc = evaluate(node.discriminant as AnyNode, env);
                const cases = node.cases as AnyNode[];
                let matched = false;
                for (const c of cases) {
                    if (!matched && c.test) {
                        const testVal = evaluate(c.test as AnyNode, env);
                        if (disc === testVal) matched = true;
                    }
                    if (!matched && !c.test) matched = true; // default case
                    if (matched) {
                        const stmts = c.consequent as AnyNode[];
                        for (const stmt of stmts) {
                            const result = evaluate(stmt, env);
                            if (result instanceof BreakSignal) return undefined;
                            if (result instanceof ReturnSignal) return result;
                        }
                    }
                }
                return undefined;
            }

            case 'BreakStatement':
                return new BreakSignal();

            case 'ContinueStatement':
                return new ContinueSignal();

            case 'TryStatement': {
                try {
                    return evaluate(node.block as AnyNode, env);
                } catch (e) {
                    if (node.handler) {
                        const catchEnv = new Environment('block', 'catch', env);
                        const handler = node.handler as AnyNode;
                        if (handler.param) {
                            const paramName = (handler.param as AnyNode).name as string;
                            catchEnv.define(paramName, e instanceof Error ? e.message : e, 'let');
                        }
                        const line = getLine(handler);
                        snapshot(`Caught error: ${e instanceof Error ? e.message : stringifyValue(e)}`, 'sync', catchEnv, line);
                        return evaluate(handler.body as AnyNode, catchEnv);
                    }
                    throw e;
                } finally {
                    if (node.finalizer) {
                        evaluate(node.finalizer as AnyNode, env);
                    }
                }
            }

            case 'ThrowStatement': {
                const value = evaluate(node.argument as AnyNode, env);
                if (value instanceof Error) throw value;
                throw new Error(String(value));
            }

            case 'SequenceExpression': {
                const exprs = node.expressions as AnyNode[];
                let result: unknown;
                for (const expr of exprs) {
                    result = evaluate(expr, env);
                }
                return result;
            }

            case 'SpreadElement': {
                return evaluate(node.argument as AnyNode, env);
            }

            case 'TaggedTemplateExpression': {
                const tag = evaluate(node.tag as AnyNode, env) as (...a: unknown[]) => unknown;
                const quasi = node.quasi as AnyNode;
                const quasis = (quasi.quasis as AnyNode[]).map(q => (q.value as { cooked: string }).cooked);
                const exprs = (quasi.expressions as AnyNode[]).map(e => evaluate(e, env));
                return tag(quasis, ...exprs);
            }

            case 'ThisExpression': {
                return env.thisBinding;
            }

            case 'AwaitExpression': {
                // Handled in evaluateCallExpression for async functions
                return evaluate(node.argument as AnyNode, env);
            }

            case 'ClassDeclaration':
            case 'ClassExpression': {
                // Simplified class support
                const className = node.id ? (node.id as AnyNode).name as string : 'AnonymousClass';
                const ctor = function (this: Record<string, unknown>, ...args: unknown[]) {
                    const instance: Record<string, unknown> = {};
                    const body = node.body as AnyNode;
                    const methods = (body.body as AnyNode[]);
                    for (const method of methods) {
                        if (method.type === 'MethodDefinition') {
                            const key = (method.key as AnyNode).name as string;
                            if (key === 'constructor') {
                                const fn = createFunction(method.value as AnyNode, env);
                                fn.call(instance, ...args);
                            } else {
                                (instance as Record<string, unknown>)[key] = createFunction(method.value as AnyNode, env);
                            }
                        }
                    }
                    return instance;
                };
                if (node.type === 'ClassDeclaration' && node.id) {
                    env.define(className, ctor, 'let');
                }
                return ctor;
            }

            case 'EmptyStatement':
                return undefined;

            default:
                return undefined;
        }
    }

    function evaluateCallExpression(node: AnyNode, env: Environment): unknown {
        const line = getLine(node);
        let fn: unknown;
        let thisArg: unknown = undefined;
        let callName = 'anonymous';

        const callee = node.callee as AnyNode;

        if (callee.type === 'MemberExpression') {
            const { obj, prop } = evaluateMemberParts(callee, env);
            thisArg = obj;
            fn = (obj as Record<string, unknown>)[prop as string];
            const objName = callee.object && (callee.object as AnyNode).type === 'Identifier'
                ? (callee.object as AnyNode).name as string
                : 'obj';
            callName = `${objName}.${prop as string}`;

            // Handle Promise .then/.catch/.finally
            if (isPromise(obj)) {
                const promise = obj as InternalPromise;
                const args = (node.arguments as AnyNode[]).map(a => evaluate(a, env));

                if (prop === 'then') {
                    const resultPromise = createPromise();
                    const onFulfilled = args[0] as ((v: unknown) => unknown) | undefined;
                    const onRejected = args[1] as ((v: unknown) => unknown) | undefined;

                    const onFulfilledName = typeof onFulfilled === 'function' && onFulfilled.name ? onFulfilled.name : 'callback';

                    if (promise.__state === 'fulfilled' && onFulfilled) {
                        microtaskQueue.push({
                            id: uid('mt'),
                            label: `.then(${onFulfilledName})`,
                            source: 'Promise.then',
                            fn: () => {
                                try {
                                    const result = onFulfilled(promise.__value);
                                    resolvePromise(resultPromise, result);
                                } catch (e) {
                                    rejectPromise(resultPromise, e);
                                }
                            },
                            args: [],
                            type: 'microtask',
                        });
                        snapshot(`Promise.then(${onFulfilledName}) added to Microtask Queue`, 'sync', env, line);
                    } else if (promise.__state === 'rejected' && onRejected) {
                        microtaskQueue.push({
                            id: uid('mt'),
                            label: `.catch(${typeof onRejected === 'function' && onRejected.name ? onRejected.name : 'callback'})`,
                            source: 'Promise.catch',
                            fn: () => {
                                try {
                                    const result = onRejected(promise.__value);
                                    resolvePromise(resultPromise, result);
                                } catch (e) {
                                    rejectPromise(resultPromise, e);
                                }
                            },
                            args: [],
                            type: 'microtask',
                        });
                    } else {
                        promise.__thenCbs.push({
                            onFulfilled,
                            onRejected,
                            resolve: (v: unknown) => resolvePromise(resultPromise, v),
                            reject: (v: unknown) => rejectPromise(resultPromise, v),
                        });
                        snapshot(`Promise.then(${onFulfilledName}) registered (promise pending)`, 'sync', env, line);
                    }
                    return resultPromise;
                }

                if (prop === 'catch') {
                    const resultPromise = createPromise();
                    const onRejected = args[0] as ((v: unknown) => unknown) | undefined;
                    promise.__thenCbs.push({
                        onFulfilled: undefined,
                        onRejected,
                        resolve: (v: unknown) => resolvePromise(resultPromise, v),
                        reject: (v: unknown) => rejectPromise(resultPromise, v),
                    });
                    return resultPromise;
                }

                if (prop === 'finally') {
                    const resultPromise = createPromise();
                    const onFinally = args[0] as (() => unknown) | undefined;
                    promise.__thenCbs.push({
                        onFulfilled: (v: unknown) => { if (onFinally) onFinally(); resolvePromise(resultPromise, v); return v; },
                        onRejected: (e: unknown) => { if (onFinally) onFinally(); rejectPromise(resultPromise, e); return e; },
                        resolve: () => { },
                        reject: () => { },
                    });
                    return resultPromise;
                }
            }

            // Handle native method calls on arrays/strings/objects
            if (typeof fn === 'function' && !(fn as unknown as Record<string, unknown>).__isInterpreted) {
                const args = (node.arguments as AnyNode[]).map(a => evaluate(a, env));
                snapshot(`Call ${callName}()`, 'sync', env, line);
                return (fn as (...a: unknown[]) => unknown).apply(obj, args);
            }
        } else if (callee.type === 'Identifier') {
            callName = callee.name as string;
            fn = env.get(callName);
        } else {
            fn = evaluate(callee, env);
        }

        const args: unknown[] = [];
        for (const a of node.arguments as AnyNode[]) {
            if (a.type === 'SpreadElement') {
                const spread = evaluate(a.argument as AnyNode, env);
                if (Array.isArray(spread)) {
                    args.push(...spread);
                }
            } else {
                args.push(evaluate(a, env));
            }
        }

        if (typeof fn !== 'function') {
            throw new Error(`${callName} is not a function`);
        }

        // Native function
        if (!(fn as unknown as Record<string, unknown>).__isInterpreted) {
            // Special handling for Promise constructor
            if (callName === 'Promise') {
                snapshot(`new Promise(executor)`, 'sync', env, line);
                return (fn as (...a: unknown[]) => unknown)(...args);
            }
            // Special handling for setTimeout/setInterval
            if (callName === 'setTimeout' || callName === 'setInterval') {
                snapshot(`${callName}() - registers callback in Web APIs`, 'sync', env, line);
                return (fn as (...a: unknown[]) => unknown)(...args);
            }
            if (callName === 'queueMicrotask') {
                snapshot(`queueMicrotask() - adds callback to Microtask Queue`, 'sync', env, line);
                return (fn as (...a: unknown[]) => unknown)(...args);
            }
            if (callName === 'fetch') {
                snapshot(`fetch() - initiates network request in Web APIs`, 'sync', env, line);
                return (fn as (...a: unknown[]) => unknown)(...args);
            }

            // console.log etc
            if (callName.startsWith('console.')) {
                const result = (fn as (...a: unknown[]) => unknown).apply(thisArg as object, args);
                snapshot(`${callName}(${args.map(a => stringifyValue(a)).join(', ')})`, 'sync', env, line);
                return result;
            }

            return (fn as (...a: unknown[]) => unknown).apply(thisArg as object, args);
        }

        // Interpreted function call
        const fnData = fn as unknown as {
            __isInterpreted: true;
            __params: AnyNode[];
            __body: AnyNode;
            __closure: Environment;
            __name: string;
            __isAsync: boolean;
        };

        // Push to call stack
        const frame: StackFrame = {
            id: uid('frame'),
            name: fnData.__name || callName,
            line,
            status: 'entering',
        };
        callStack.push(frame);
        snapshot(`Call ${frame.name}()`, 'sync', env, line);
        frame.status = 'active';

        // Create function environment
        const fnEnv = new Environment('function', fnData.__name || callName, fnData.__closure);
        fnEnv.thisBinding = thisArg;

        // Bind parameters
        for (let i = 0; i < fnData.__params.length; i++) {
            const param = fnData.__params[i];
            if (param.type === 'Identifier') {
                fnEnv.define(param.name as string, args[i], 'param');
            } else if (param.type === 'AssignmentPattern') {
                const name = (param.left as AnyNode).name as string;
                fnEnv.define(name, args[i] !== undefined ? args[i] : evaluate(param.right as AnyNode, env), 'param');
            } else if (param.type === 'RestElement') {
                const name = (param.argument as AnyNode).name as string;
                fnEnv.define(name, args.slice(i), 'param');
            }
        }

        // Execute function body
        let result: unknown;
        try {
            result = evaluate(fnData.__body, fnEnv);
        } catch (e) {
            callStack.pop();
            throw e;
        }

        if (result instanceof ReturnSignal) {
            result = result.value;
        }

        // Pop from call stack
        frame.status = 'exiting';
        snapshot(`Return from ${frame.name}() => ${stringifyValue(result)}`, 'sync', fnEnv, line);
        callStack.pop();

        // Handle async function
        if (fnData.__isAsync && !isPromise(result)) {
            const p = createPromise();
            resolvePromise(p, result);
            return p;
        }

        return result;
    }

    function evaluateNewExpression(node: AnyNode, env: Environment): unknown {
        const callee = node.callee as AnyNode;
        const fn = evaluate(callee, env) as (...a: unknown[]) => unknown;
        const args = (node.arguments as AnyNode[]).map((a: AnyNode) => evaluate(a, env));
        const line = getLine(node);

        const callName = callee.type === 'Identifier' ? callee.name as string : 'Constructor';

        // Handle Promise constructor specifically
        if (callName === 'Promise') {
            snapshot(`new Promise(executor)`, 'sync', env, line);
            return fn(...args);
        }

        // For interpreted functions
        if ((fn as unknown as Record<string, unknown>).__isInterpreted) {
            const frame: StackFrame = {
                id: uid('frame'),
                name: `new ${callName}`,
                line,
                status: 'entering',
            };
            callStack.push(frame);
            snapshot(`new ${callName}()`, 'sync', env, line);
            frame.status = 'active';

            const fnData = fn as unknown as {
                __params: AnyNode[];
                __body: AnyNode;
                __closure: Environment;
                __name: string;
            };

            const instance: Record<string, unknown> = {};
            const fnEnv = new Environment('function', callName, fnData.__closure);
            fnEnv.thisBinding = instance;

            for (let i = 0; i < fnData.__params.length; i++) {
                const param = fnData.__params[i];
                if (param.type === 'Identifier') {
                    fnEnv.define(param.name as string, args[i], 'param');
                }
            }

            let result = evaluate(fnData.__body, fnEnv);
            if (result instanceof ReturnSignal) {
                result = result.value;
                if (typeof result === 'object' && result !== null) {
                    frame.status = 'exiting';
                    callStack.pop();
                    return result;
                }
            }

            frame.status = 'exiting';
            snapshot(`Return from new ${callName}()`, 'sync', fnEnv, line);
            callStack.pop();
            return instance;
        }

        // Native constructor
        snapshot(`new ${callName}()`, 'sync', env, line);
        return fn(...args);
    }

    function evaluateMemberParts(node: AnyNode, env: Environment): { obj: unknown; prop: unknown } {
        const obj = evaluate(node.object as AnyNode, env);
        let prop: unknown;
        if (node.computed) {
            prop = evaluate(node.property as AnyNode, env);
        } else {
            prop = (node.property as AnyNode).name ?? (node.property as AnyNode).value;
        }
        return { obj, prop };
    }

    function evaluateAssignment(node: AnyNode, env: Environment): unknown {
        const line = getLine(node);
        const op = node.operator as string;
        const right = evaluate(node.right as AnyNode, env);
        const left = node.left as AnyNode;

        if (left.type === 'Identifier') {
            const name = left.name as string;
            let value = right;
            if (op !== '=') {
                const current = env.get(name);
                value = evalBinaryOp(op.slice(0, -1), current, right);
            }
            env.set(name, value);
            snapshot(`${name} ${op} ${stringifyValue(right)} => ${stringifyValue(value)}`, 'sync', env, line);
            return value;
        }

        if (left.type === 'MemberExpression') {
            const { obj, prop } = evaluateMemberParts(left, env);
            let value = right;
            if (op !== '=') {
                const current = (obj as Record<string, unknown>)[prop as string];
                value = evalBinaryOp(op.slice(0, -1), current, right);
            }
            (obj as Record<string, unknown>)[prop as string] = value;
            return value;
        }

        return right;
    }

    function createFunction(node: AnyNode, env: Environment): (...args: unknown[]) => unknown {
        const params = (node.params ?? []) as AnyNode[];
        const body = node.body as AnyNode;
        const name = node.id ? (node.id as AnyNode).name as string : '';
        const isAsync = !!node.async;

        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const fn = function (_this: unknown, ..._args: unknown[]): unknown {
            // This is a wrapper; actual execution happens in evaluateCallExpression
            return undefined;
        };

        Object.defineProperty(fn, 'name', { value: name || 'anonymous' });
        const fnAny = fn as unknown as Record<string, unknown>;
        fnAny.__isInterpreted = true;
        fnAny.__params = params;
        fnAny.__body = body;
        fnAny.__closure = env;
        fnAny.__name = name;
        fnAny.__isAsync = isAsync;

        return fn;
    }

    function evalBinaryOp(op: string, left: unknown, right: unknown): unknown {
        switch (op) {
            case '+': return typeof left === 'string' || typeof right === 'string' ? String(left) + String(right) : (left as number) + (right as number);
            case '-': return (left as number) - (right as number);
            case '*': return (left as number) * (right as number);
            case '/': return (left as number) / (right as number);
            case '%': return (left as number) % (right as number);
            case '**': return (left as number) ** (right as number);
            case '==': return left == right;
            case '!=': return left != right;
            case '===': return left === right;
            case '!==': return left !== right;
            case '<': return (left as number) < (right as number);
            case '>': return (left as number) > (right as number);
            case '<=': return (left as number) <= (right as number);
            case '>=': return (left as number) >= (right as number);
            case '&': return (left as number) & (right as number);
            case '|': return (left as number) | (right as number);
            case '^': return (left as number) ^ (right as number);
            case '<<': return (left as number) << (right as number);
            case '>>': return (left as number) >> (right as number);
            case '>>>': return (left as number) >>> (right as number);
            case 'instanceof': return false; // simplified
            case 'in': return (right as Record<string, unknown>) !== null && typeof right === 'object' && (left as string) in (right as Record<string, unknown>);
            default: return undefined;
        }
    }

    function evalUnaryOp(op: string, arg: unknown, argNode: AnyNode, env: Environment): unknown {
        switch (op) {
            case '-': return -(arg as number);
            case '+': return +(arg as number);
            case '!': return !arg;
            case '~': return ~(arg as number);
            case 'typeof': {
                if (argNode.type === 'Identifier') {
                    try {
                        const val = env.get(argNode.name as string);
                        return typeof val;
                    } catch {
                        return 'undefined';
                    }
                }
                return typeof arg;
            }
            case 'void': return undefined;
            default: return undefined;
        }
    }

    // ---- Event Loop Simulation ----
    function tickTimers(): void {
        const toRemove: number[] = [];
        for (let i = 0; i < webAPIs.length; i++) {
            webAPIs[i].remaining--;
            if (webAPIs[i].remaining <= 0) {
                const timer = webAPIs[i];
                taskQueue.push({
                    id: uid('task'),
                    label: timer.label.replace(/^(setTimeout|setInterval|fetch)\(/, '').replace(/\)$/, '') || timer.callback,
                    source: timer.label,
                    fn: timer.fn,
                    args: [],
                    type: 'task',
                });
                if (timer.interval) {
                    timer.remaining = timer.totalTicks;
                } else {
                    toRemove.push(i);
                }
            }
        }
        for (let i = toRemove.length - 1; i >= 0; i--) {
            webAPIs.splice(toRemove[i], 1);
        }
    }

    function runEventLoop(env: Environment): void {
        let loopGuard = 0;
        const maxLoops = 500;

        while ((microtaskQueue.length > 0 || taskQueue.length > 0 || webAPIs.length > 0) && loopGuard < maxLoops) {
            loopGuard++;

            // 1. Drain microtask queue
            while (microtaskQueue.length > 0) {
                eventLoopPhase = 'microtasks';
                const mt = microtaskQueue.shift()!;
                snapshot(`Event Loop: Processing microtask "${mt.label}"`, 'microtask-drain', env);

                const frame: StackFrame = {
                    id: mt.id,
                    name: mt.label,
                    line: currentLine,
                    status: 'entering',
                };
                callStack.push(frame);
                frame.status = 'active';
                snapshot(`Executing microtask: ${mt.label}`, 'microtask-drain', env);

                try {
                    mt.fn(...mt.args);
                } catch (e) {
                    consoleOutput.push({ type: 'error', args: [e instanceof Error ? e.message : String(e)] });
                }

                frame.status = 'exiting';
                callStack.pop();
                snapshot(`Microtask ${mt.label} completed`, 'microtask-drain', env);
            }

            // 2. Tick timers and check if any are ready
            if (webAPIs.length > 0) {
                eventLoopPhase = 'render';
                tickTimers();
                if (taskQueue.length > 0 || webAPIs.length > 0) {
                    snapshot(`Event Loop: Timers ticked, checking queues`, 'event-loop-check', env);
                }
            }

            // 3. Pick one task from task queue
            if (taskQueue.length > 0) {
                eventLoopPhase = 'tasks';
                const task = taskQueue.shift()!;
                snapshot(`Event Loop: Picking task "${task.label}" from Task Queue`, 'task-pickup', env);

                const frame: StackFrame = {
                    id: task.id,
                    name: task.label,
                    line: currentLine,
                    status: 'entering',
                };
                callStack.push(frame);
                frame.status = 'active';
                snapshot(`Executing task: ${task.label}`, 'task-pickup', env);

                try {
                    task.fn(...task.args);
                } catch (e) {
                    consoleOutput.push({ type: 'error', args: [e instanceof Error ? e.message : String(e)] });
                }

                frame.status = 'exiting';
                callStack.pop();
                snapshot(`Task ${task.label} completed`, 'task-pickup', env);
            } else if (webAPIs.length > 0 && microtaskQueue.length === 0) {
                // Only timers remain, keep ticking
                eventLoopPhase = 'render';
                tickTimers();
                if (webAPIs.length > 0 && taskQueue.length === 0 && microtaskQueue.length === 0) {
                    snapshot(`Event Loop: Waiting for Web API timers...`, 'event-loop-check', env);
                    // tick again
                    tickTimers();
                }
            }

            // Check for event loop end
            if (microtaskQueue.length === 0 && taskQueue.length === 0 && webAPIs.length === 0) {
                break;
            }
        }
    }

    // ---- Main Execution ----
    try {
        const globalEnv = new Environment('global', 'Global', null);
        setupGlobals(globalEnv);

        // Push global execution context
        const globalFrame: StackFrame = {
            id: uid('frame'),
            name: 'Global',
            line: 1,
            status: 'entering',
        };
        callStack.push(globalFrame);
        eventLoopPhase = 'call-stack';
        snapshot('Start: Global Execution Context created', 'sync', globalEnv, 1);
        globalFrame.status = 'active';

        // Execute synchronous code
        evaluate(ast as unknown as AnyNode, globalEnv);

        // Pop global frame
        globalFrame.status = 'exiting';
        snapshot('Global synchronous code completed', 'sync', globalEnv);
        callStack.pop();

        // Run event loop
        if (microtaskQueue.length > 0 || taskQueue.length > 0 || webAPIs.length > 0) {
            eventLoopPhase = 'microtasks';
            snapshot('Event Loop begins: checking Microtask Queue', 'event-loop-check', globalEnv);
            runEventLoop(globalEnv);
        }

        eventLoopPhase = 'call-stack';
        snapshot('Execution complete', 'sync', globalEnv);

        return { timeline, error: null };
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // Add final error snapshot
        const errorEnv = new Environment('global', 'Global', null);
        timeline.push({
            step: stepCount,
            phase: 'sync',
            callStack: cloneStack(),
            executionContexts: errorEnv.getChain(),
            webAPIs: cloneWebAPIs(),
            taskQueue: cloneQueue(taskQueue),
            microtaskQueue: cloneQueue(microtaskQueue),
            currentLine,
            eventLoopPhase,
            consoleOutput: [...consoleOutput],
            description: `Error: ${msg}`,
        });
        return { timeline, error: msg };
    }
}
