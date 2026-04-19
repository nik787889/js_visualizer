import { Header } from './components/layout/Header';
import { Controls } from './components/layout/Controls';
import { CodeEditor } from './components/editor/CodeEditor';
import { CallStack } from './components/visualization/CallStack';
import { WebAPIs } from './components/visualization/WebAPIs';
import { TaskQueue } from './components/visualization/TaskQueue';
import { MicrotaskQueue } from './components/visualization/MicrotaskQueue';
import { EventLoop } from './components/visualization/EventLoop';
import { ExecutionContext } from './components/visualization/ExecutionContext';
import { ConsoleOutput } from './components/visualization/ConsoleOutput';
import { useExecutionStore } from './store/execution-store';

export default function App() {
  const error = useExecutionStore(s => s.error);
  const timeline = useExecutionStore(s => s.timeline);

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-bg-primary">
      <Header />

      {error && (
        <div className="px-4 py-2 bg-accent-red/10 border-b border-accent-red/30 text-accent-red text-xs font-mono shrink-0">
          Error: {error}
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {/* Left: Code Editor */}
        <div className="w-[38%] min-w-[300px] border-r border-border flex flex-col">
          <div className="px-3 py-1.5 border-b border-border bg-bg-secondary shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Source Code</span>
          </div>
          <div className="flex-1 min-h-0 bg-bg-secondary">
            <CodeEditor />
          </div>
        </div>

        {/* Right: Visualization panels */}
        <div className="flex-1 min-h-0 flex flex-col">
          {timeline.length === 0 ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-accent-blue/20 to-accent-purple/20 border border-border flex items-center justify-center">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent-blue">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                </div>
                <p className="text-sm text-text-secondary mb-1">Paste your JavaScript code and click <strong className="text-text-primary">Run</strong></p>
                <p className="text-xs text-text-muted">Or select an example from the dropdown above</p>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 grid grid-cols-[1fr_140px_1fr] grid-rows-[1fr_1fr_auto] gap-2 p-2 overflow-auto">
              {/* Row 1 */}
              <div className="row-span-1">
                <CallStack />
              </div>
              <div className="row-span-2 flex items-center justify-center">
                <EventLoop />
              </div>
              <div className="row-span-1">
                <WebAPIs />
              </div>

              {/* Row 2 */}
              <div>
                <MicrotaskQueue />
              </div>
              <div>
                <TaskQueue />
              </div>

              {/* Row 3 */}
              <div>
                <ExecutionContext />
              </div>
              <div className="col-span-2">
                <ConsoleOutput />
              </div>
            </div>
          )}
        </div>
      </div>

      <Controls />
    </div>
  );
}
