export const EXAMPLES = [
    {
        name: 'Call Stack',
        description: 'Nested function calls',
        code: `function multiply(a, b) {
  return a * b;
}

function square(n) {
  return multiply(n, n);
}

function printSquare(n) {
  const result = square(n);
  console.log(result);
}

printSquare(4);`,
    },
    {
        name: 'setTimeout',
        description: 'Task queue & Web APIs',
        code: `console.log("Start");

setTimeout(function timer() {
  console.log("Timer callback");
}, 1000);

console.log("End");`,
    },
    {
        name: 'Promise',
        description: 'Microtask queue',
        code: `console.log("Start");

Promise.resolve("Resolved!")
  .then(function onFulfilled(value) {
    console.log(value);
  });

console.log("End");`,
    },
    {
        name: 'Mixed Async',
        description: 'Promise vs setTimeout ordering',
        code: `console.log("Script start");

setTimeout(function timeout() {
  console.log("setTimeout");
}, 0);

Promise.resolve()
  .then(function promise1() {
    console.log("Promise 1");
  })
  .then(function promise2() {
    console.log("Promise 2");
  });

console.log("Script end");`,
    },
    {
        name: 'Async/Await',
        description: 'Async function execution',
        code: `function resolveAfter() {
  return new Promise(function executor(resolve) {
    setTimeout(function delayResolve() {
      resolve("Resolved!");
    }, 500);
  });
}

console.log("Before async call");

const promise = resolveAfter();
promise.then(function onResult(result) {
  console.log(result);
});

console.log("After async call");`,
    },
    {
        name: 'Multiple Timers',
        description: 'Timer ordering',
        code: `console.log("Start");

setTimeout(function timerA() {
  console.log("Timer A (100ms)");
}, 100);

setTimeout(function timerB() {
  console.log("Timer B (0ms)");
}, 0);

setTimeout(function timerC() {
  console.log("Timer C (200ms)");
}, 200);

console.log("End");`,
    },
    {
        name: 'Closures',
        description: 'Scope chain visualization',
        code: `function outer() {
  const x = 10;
  
  function inner() {
    const y = 20;
    console.log(x + y);
  }
  
  inner();
}

outer();`,
    },
];
