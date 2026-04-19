import { useRef, useEffect, useCallback } from 'react';
import { EditorView, lineNumbers, highlightActiveLine, highlightActiveLineGutter, keymap } from '@codemirror/view';
import { EditorState, type Extension } from '@codemirror/state';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { autocompletion } from '@codemirror/autocomplete';
import { StateEffect, StateField, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet } from '@codemirror/view';
import { useExecutionStore } from '../../store/execution-store';

// Line highlight effect
const setHighlightLine = StateEffect.define<number>();
const highlightLineField = StateField.define<DecorationSet>({
    create() { return Decoration.none; },
    update(decorations, tr) {
        for (const e of tr.effects) {
            if (e.is(setHighlightLine)) {
                const lineNo = e.value;
                if (lineNo < 1 || lineNo > tr.state.doc.lines) return Decoration.none;
                const line = tr.state.doc.line(lineNo);
                const deco: Range<Decoration>[] = [
                    Decoration.line({ class: 'cm-highlighted-line' }).range(line.from)
                ];
                return Decoration.set(deco);
            }
        }
        return decorations;
    },
    provide: f => EditorView.decorations.from(f),
});

export function CodeEditor() {
    const editorRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const code = useExecutionStore(s => s.code);
    const setCode = useExecutionStore(s => s.setCode);
    const timeline = useExecutionStore(s => s.timeline);
    const currentStepIndex = useExecutionStore(s => s.currentStepIndex);

    const currentLine = timeline.length > 0 ? timeline[currentStepIndex]?.currentLine ?? 0 : 0;

    const onChangeCallback = useCallback((code: string) => {
        setCode(code);
    }, [setCode]);

    useEffect(() => {
        if (!editorRef.current) return;

        const updateListener = EditorView.updateListener.of((update) => {
            if (update.docChanged) {
                onChangeCallback(update.state.doc.toString());
            }
        });

        const extensions: Extension[] = [
            lineNumbers(),
            highlightActiveLine(),
            highlightActiveLineGutter(),
            history(),
            javascript(),
            oneDark,
            autocompletion(),
            keymap.of([...defaultKeymap, ...historyKeymap]),
            highlightLineField,
            updateListener,
            EditorView.theme({
                '&': { height: '100%' },
                '.cm-content': { padding: '8px 0' },
                '.cm-line': { padding: '0 12px' },
            }),
        ];

        const state = EditorState.create({
            doc: code,
            extensions,
        });

        const view = new EditorView({
            state,
            parent: editorRef.current,
        });

        viewRef.current = view;

        return () => {
            view.destroy();
            viewRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update code when store code changes externally (e.g., loading example)
    useEffect(() => {
        const view = viewRef.current;
        if (!view) return;
        const currentDoc = view.state.doc.toString();
        if (currentDoc !== code) {
            view.dispatch({
                changes: { from: 0, to: currentDoc.length, insert: code },
            });
        }
    }, [code]);

    // Highlight current line
    useEffect(() => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
            effects: setHighlightLine.of(currentLine),
        });
    }, [currentLine]);

    return (
        <div ref={editorRef} className="h-full w-full overflow-hidden" />
    );
}
