import type { VariableInfo, ExecutionContextInfo } from './types';

let envIdCounter = 0;

export class Environment {
  id: string;
  type: 'global' | 'function' | 'block';
  name: string;
  parent: Environment | null;
  variables: Map<string, { value: unknown; kind: 'var' | 'let' | 'const' | 'param' }>;
  thisBinding: unknown;

  constructor(
    type: 'global' | 'function' | 'block',
    name: string,
    parent: Environment | null = null,
  ) {
    this.id = `env_${envIdCounter++}`;
    this.type = type;
    this.name = name;
    this.parent = parent;
    this.variables = new Map();
    this.thisBinding = undefined;
  }

  define(name: string, value: unknown, kind: 'var' | 'let' | 'const' | 'param'): void {
    if (kind === 'var') {
      const funcEnv = this.findFunctionScope();
      funcEnv.variables.set(name, { value, kind });
    } else {
      this.variables.set(name, { value, kind });
    }
  }

  get(name: string): unknown {
    const entry = this.variables.get(name);
    if (entry !== undefined) return entry.value;
    if (this.parent) return this.parent.get(name);
    throw new Error(`${name} is not defined`);
  }

  set(name: string, value: unknown): void {
    const entry = this.variables.get(name);
    if (entry !== undefined) {
      if (entry.kind === 'const') throw new Error('Assignment to constant variable.');
      entry.value = value;
      return;
    }
    if (this.parent) {
      this.parent.set(name, value);
      return;
    }
    throw new Error(`${name} is not defined`);
  }

  has(name: string): boolean {
    if (this.variables.has(name)) return true;
    if (this.parent) return this.parent.has(name);
    return false;
  }

  findFunctionScope(): Environment {
    if (this.type === 'function' || this.type === 'global') return this;
    if (this.parent) return this.parent.findFunctionScope();
    return this;
  }

  private static BUILTIN_NAMES = new Set([
    'console', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
    'queueMicrotask', 'Promise', 'fetch', 'undefined', 'null', 'NaN',
    'Infinity', 'Math', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
    'JSON', 'Array', 'Object', 'String', 'Number', 'Boolean',
    'Error', 'TypeError', 'RangeError',
  ]);

  toContextInfo(): ExecutionContextInfo {
    const variables: Record<string, VariableInfo> = {};
    this.variables.forEach((v, k) => {
      if (!Environment.BUILTIN_NAMES.has(k)) {
        variables[k] = { value: stringifyValue(v.value), kind: v.kind };
      }
    });
    return {
      id: this.id,
      type: this.type,
      name: this.name,
      variables,
      parentId: this.parent?.id ?? null,
    };
  }

  getChain(): ExecutionContextInfo[] {
    const chain: ExecutionContextInfo[] = [this.toContextInfo()];
    let current: Environment | null = this.parent;
    while (current) {
      chain.push(current.toContextInfo());
      current = current.parent;
    }
    return chain;
  }
}

export function resetEnvCounter(): void {
  envIdCounter = 0;
}

export function stringifyValue(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return `"${value}"`;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'function') return `[Function]`;
  if (Array.isArray(value)) {
    if (value.length <= 5) {
      return `[${value.map(v => stringifyValue(v)).join(', ')}]`;
    }
    return `[Array(${value.length})]`;
  }
  if (value && typeof value === 'object') {
    if ((value as Record<string, unknown>).__type === 'promise') return `Promise`;
    const keys = Object.keys(value);
    if (keys.length <= 3) {
      const entries = keys.map(k => `${k}: ${stringifyValue((value as Record<string, unknown>)[k])}`);
      return `{${entries.join(', ')}}`;
    }
    return `{Object}`;
  }
  return String(value);
}
