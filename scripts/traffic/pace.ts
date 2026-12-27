import { schedule } from "../../src/lib/start-plan";

// A single cue to Show Video starts one real player. Space requests across every
// window, honor a busy response, and drop work for cameras that have scrolled away.
interface Start {
  signal: AbortSignal;
  priority: () => boolean;
  position: number;
  task: () => Promise<void>;
  scheduled: (eta: number) => void;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

export class StartQueue {
  private starts: number[] = [];
  private blockedUntil = 0;
  private jobs: Start[] = [];
  private running = false;
  private timer?: NodeJS.Timeout;

  constructor(private readonly gap = 1700) {}
  backoff(seconds: number) {
    this.blockedUntil = Math.max(this.blockedUntil, Date.now() + seconds * 1000);
    this.drain();
  }
  run(
    signal: AbortSignal,
    priority: () => boolean,
    task: () => Promise<void>,
    scheduled: (eta: number) => void = () => {},
    position = 0,
  ) {
    return new Promise<void>((resolve, reject) => {
      this.jobs.push({ signal, priority, position, task, scheduled, resolve, reject });
      signal.addEventListener("abort", () => this.drain(), { once: true });
      this.drain();
    });
  }
  drain() {
    if (this.running) return;
    clearTimeout(this.timer);
    this.jobs = this.jobs.filter((job) => {
      if (!job.signal.aborted) return true;
      job.reject(job.signal.reason);
      return false;
    });
    if (!this.jobs.length) return;
    this.jobs.sort((a, b) => Number(b.priority()) - Number(a.priority()) || a.position - b.position);
    const now = Date.now();
    const planned = schedule(this.starts, this.jobs.length, now, this.blockedUntil, this.gap);
    this.jobs.forEach((job, i) => job.scheduled(planned[i]));
    if (planned[0] > now) {
      this.timer = setTimeout(() => this.drain(), Math.min(planned[0] - now, 60000));
      return;
    }
    this.running = true;
    const job = this.jobs.shift()!;
    void job
      .task()
      .then(() => {
        this.starts = [...this.starts.slice(-7), Date.now()];
        job.resolve();
      }, job.reject)
      .finally(() => {
        this.running = false;
        this.drain();
      });
  }
}
