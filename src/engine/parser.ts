import * as acorn from 'acorn';
import type { Program } from 'acorn';

export function parseCode(source: string): { ast: Program | null; error: string | null } {
    try {
        const ast = acorn.parse(source, {
            ecmaVersion: 2022,
            sourceType: 'script',
            locations: true,
            ranges: true,
        });
        return { ast, error: null };
    } catch (e: unknown) {
        const err = e as { message?: string; loc?: { line: number; column: number } };
        const line = err.loc ? ` (line ${err.loc.line}, col ${err.loc.column})` : '';
        return { ast: null, error: `${err.message || 'Parse error'}${line}` };
    }
}
