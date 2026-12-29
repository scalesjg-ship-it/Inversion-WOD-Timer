/** Runs a settings write only after the stored document has been loaded. */
export interface ReadyGate {
  open(): void;
  run<T>(task: () => Promise<T> | T): Promise<T>;
}

export function createReadyGate(): ReadyGate {
  let opened = false;
  let release: () => void = () => undefined;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    open() {
      if (opened) return;
      opened = true;
      release();
    },
    run(task) {
      return pending.then(task);
    },
  };
}
