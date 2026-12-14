import type { BrowserWindow, WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';

export type WebMcpToolRequest = {
  ownerId: string;
  browserId: string;
  origin: string;
  name: string;
  input: Record<string, unknown>;
  signal: AbortSignal;
};

type PageTool = {
  name: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: unknown;
};
type Registration = PageTool & { id: string };
type Host = { ownerId: string; browserId: string; browserWindow: BrowserWindow; webContents: WebContents };
type Approve = (request: WebMcpToolRequest, parent: BrowserWindow) => Promise<boolean>;

// Bound page-controlled data before it travels through the host's transport.
function bounded<T>(value: T, error: string): T {
  if (Buffer.byteLength(JSON.stringify(value)) > 1_048_576) throw new Error(error);
  return value;
}

// One debugger attachment per document. Only the opaque registration ID crosses back
// from the caller. Frame, site and tool identity all come from the guest.
export class WebMcpSession {
  private readonly registrations = new Map<string, Registration>();
  private readonly document = new AbortController();
  private readonly responses = new EventEmitter();
  private readonly url: URL;
  private readonly cdp: WebContents['debugger'];
  private readonly ready: Promise<void>;
  private frameId?: string;
  private loaderId?: string;
  private busy = false;
  private catalogChanged?: () => void;

  constructor(private readonly host: Host, private readonly approve?: Approve) {
    this.url = new URL(host.webContents.getURL());
    this.cdp = host.webContents.debugger;
    const { protocol, hostname } = this.url;
    if (protocol !== 'https:' && !(protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname))) {
      throw new Error('WebMCP requires HTTPS or localhost.');
    }
    if (this.cdp.isAttached()) throw new Error('Browser debugger is already in use.');
    this.cdp.attach('1.3');
    this.cdp.on('message', this.message);
    this.cdp.on('detach', this.detached);
    host.webContents.on('did-start-navigation', this.navigation);
    host.webContents.on('destroyed', this.close);
    this.ready = this.enable().catch(error => { this.close(); throw error; });
  }

  get closed(): boolean { return this.document.signal.aborted; }

  private async enable(): Promise<void> {
    const { frameTree: { frame } } = await this.cdp.sendCommand('Page.getFrameTree');
    if (this.closed || new URL(frame.url).origin !== this.url.origin) throw new Error('Stale page.');
    this.frameId = frame.id;
    this.loaderId = frame.loaderId;
    await this.cdp.sendCommand('WebMCP.enable');
    if (!this.closed) await this.initialCatalog();
  }

  // WebMCP.enable subscribes to changes. Apps can still be booting after loadURL
  // and emit one event per tool. Share one bounded wait across initial lookups.
  private initialCatalog(): Promise<void> {
    return new Promise(resolve => {
      const { signal } = this.document;
      let quiet: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        clearTimeout(deadline);
        clearTimeout(quiet);
        signal.removeEventListener('abort', finish);
        this.catalogChanged = undefined;
        resolve();
      };
      const deadline = setTimeout(finish, 12_000);
      signal.addEventListener('abort', finish, { once: true });
      this.catalogChanged = () => {
        clearTimeout(quiet);
        if (this.registrations.size) quiet = setTimeout(finish, 150);
      };
      this.catalogChanged();
    });
  }

  private navigation = (event: { isMainFrame: boolean }) => {
    if (event.isMainFrame) this.close();
  };

  private detached = () => this.dispose(false);
  close = () => this.dispose(true);

  private dispose(detach: boolean): void {
    if (this.closed) return;
    this.document.abort();
    this.registrations.clear();
    const guest = this.host.webContents;
    guest.removeListener('did-start-navigation', this.navigation);
    guest.removeListener('destroyed', this.close);
    this.cdp.removeListener('message', this.message);
    this.cdp.removeListener('detach', this.detached);
    if (detach && !guest.isDestroyed() && this.cdp.isAttached()) this.cdp.detach();
  }

  private message = (_event: unknown, method: string, params: Record<string, unknown>) => {
    if (method === 'WebMCP.toolResponded') {
      this.responses.emit(String(params.invocationId), params);
    } else if (method === 'WebMCP.toolsAdded' || method === 'WebMCP.toolsRemoved') {
      for (const tool of params.tools as Array<PageTool & { frameId: string }>) {
        if (tool.frameId !== this.frameId) continue;
        const { name, description, inputSchema, annotations } = tool;
        if (method === 'WebMCP.toolsRemoved') this.registrations.delete(name);
        else this.registrations.set(name, { id: randomUUID(), name, description, inputSchema, annotations });
        this.catalogChanged?.();
      }
    }
  };

  // Drain registration changes queued by the renderer and reject a replaced document.
  private async checkDocument(): Promise<void> {
    if (this.closed) throw new Error('Stale page tool.');
    const { frameTree: { frame } } = await this.cdp.sendCommand('Page.getFrameTree');
    if (this.closed || frame.id !== this.frameId || frame.loaderId !== this.loaderId || this.host.webContents.getURL() !== this.url.href) {
      this.close();
      throw new Error('Stale page tool. List tools again.');
    }
  }

  async list() {
    await this.ready;
    await this.checkDocument();
    return structuredClone(bounded({ origin: this.url.origin, tools: [...this.registrations.values()] }, 'Page tool catalog is too large.'));
  }

  async call(args: Record<string, unknown>) {
    await this.ready;
    const tool = [...this.registrations.values()].find(item => item.id === args.id);
    if (!tool || this.closed) throw new Error('Stale page tool. List tools again.');
    if (this.busy) throw new Error('Another page tool is pending.');
    if (!args.input || typeof args.input !== 'object' || Array.isArray(args.input)) throw new Error('Expected a tool input object.');
    const input = structuredClone(args.input as Record<string, unknown>);
    const { ownerId, browserId, browserWindow } = this.host;
    const { origin } = this.url;
    const { name } = tool;
    this.busy = true;
    try {
      const approved = await this.approve?.({ ownerId, browserId, origin, name, input: structuredClone(input), signal: this.document.signal }, browserWindow);
      await this.checkDocument();
      if (this.closed || this.registrations.get(name) !== tool) {
        throw new Error('Stale page tool. List tools again.');
      }
      if (approved !== true) throw new Error('Page tool permission denied.');
      const { invocationId } = await this.cdp.sendCommand('WebMCP.invokeTool', { frameId: this.frameId, toolName: name, input });
      const signal = AbortSignal.any([this.document.signal, AbortSignal.timeout(20_000)]);
      const [result] = await once(this.responses, invocationId, { signal }).catch(() => {
        if (!this.closed) void this.cdp.sendCommand('WebMCP.cancelInvocation', { invocationId }).catch(() => {});
        throw new Error('Page tool outcome unknown. Check the page before retrying.');
      });
      bounded(result, 'Page tool response is too large. Check the page before retrying.');
      if (result.status !== 'Completed') throw new Error(result.errorText ?? result.status);
      return { origin, name, output: result.output };
    } finally {
      this.busy = false;
    }
  }
}
