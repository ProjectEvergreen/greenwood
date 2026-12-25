// https://amagiacademy.com/blog/posts/2021-04-09/node-worker-threads-pool
// https://nodejs.org/api/async_context.html#using-asyncresource-for-a-worker-thread-pool
import { AsyncResource } from "node:async_hooks";
import { EventEmitter } from "node:events";
import { Worker } from "node:worker_threads";

const kTaskInfo = Symbol("kTaskInfo");
const kWorkerFreedEvent = Symbol("kWorkerFreedEvent");

class WorkerPoolTaskInfo extends AsyncResource {
  constructor(callback) {
    super("WorkerPoolTaskInfo");
    this.callback = callback;
  }

  done(err, result) {
    this.runInAsyncScope(this.callback, null, err, result);
    this.emitDestroy();
  }
}

class WorkerPool extends EventEmitter {
  constructor(numThreads, workerFile) {
    super();
    this.numThreads = numThreads;
    this.workerFile = workerFile;
    this.workers = [];
    this.freeWorkers = [];
    this.tasks = [];

    for (let i = 0; i < numThreads; i += 1) {
      this.addNewWorker();

      // Any time the kWorkerFreedEvent is emitted, dispatch
      // the next task pending in the queue, if any.
      this.on(kWorkerFreedEvent, () => {
        if (this.tasks.length > 0) {
          const { task, callback } = this.tasks.shift();
          this.runTask(task, callback);
        }
      });
    }
  }

  addNewWorker() {
    const worker = new Worker(this.workerFile);

    worker.on("message", (result) => {
      worker[kTaskInfo].done(null, result);
      worker[kTaskInfo] = null;

      this.freeWorkers.push(worker);
      this.emit(kWorkerFreedEvent);
    });

    worker.on("error", (err) => {
      if (worker[kTaskInfo]) {
        worker[kTaskInfo].done(err, null);
        worker[kTaskInfo] = null;
      } else {
        this.emit("error", err);
      }
      this.workers.splice(this.workers.indexOf(worker), 1);
      this.addNewWorker();
    });

    worker.on("exit", (code) => {
      if (worker[kTaskInfo]) {
        worker[kTaskInfo].done(new Error(`Worker stopped with exit code ${code}`), null);
        worker[kTaskInfo] = null;
      }
    });

    this.workers.push(worker);
    this.freeWorkers.push(worker);
    this.emit(kWorkerFreedEvent);
  }

  runTask(task, callback) {
    if (this.freeWorkers.length === 0) {
      // No free threads, wait until a worker thread becomes free.
      this.tasks.push({ task, callback });
      return;
    }

    const worker = this.freeWorkers.pop();

    worker[kTaskInfo] = new WorkerPoolTaskInfo(callback);
    worker.postMessage(task);
  }

  close() {
    for (const worker of this.workers) {
      worker.terminate();
    }
  }
}

export { WorkerPool };
