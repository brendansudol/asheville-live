// A full wall can bring more than one hundred previews on screen simultaneously.
// Cap concurrent requests, skipping work for tiles that have since left the viewport.
export function createQueue(limit: number) {
  let running = 0;
  const pending: Array<() => void> = [];
  const run = () => {
    while (running < limit && pending.length > 0) pending.shift()!();
  };
  return <T>(signal: AbortSignal, task: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      pending.push(() => {
        if (signal.aborted) {
          reject(signal.reason);
          return;
        }
        running++;
        void Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            running--;
            run();
          });
      });
      run();
    });
}
export const queueFrame = createQueue(6);
