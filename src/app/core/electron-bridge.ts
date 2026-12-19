/**
 * The only place in the Angular app that touches `window.api`, the object the preload script
 * exposes through the context bridge. The transport stays behind one class. So a move to
 * another shell (for example Tauri) replaces this file on the window side, not every component.
 * The main-process side, the worker windows and the overlays still need their own work.
 * Only IpcService may use it. Components go through IpcService.
 * Run `node tools/electron-bridge-check.mjs` to see the rule enforced.
 */
export class ElectronBridge {

    /**
     * True when the preload script has exposed `window.api`. It is missing when the page runs
     * outside Electron (for example in a plain browser), so callers can skip the setup.
     */
    public get isAvailable(): boolean {
        return !!window.api;
    }










    /**
     * The IPC channel functions (send, once, on, invoke) of the preload script. They pass through
     * unchanged, so channels, payloads and call order stay as the main process expects.
     * Undefined when `window.api` is not exposed.
     */
    public get ipc(): Window[ 'api' ][ 'ipc' ] {
        return window.api?.ipc;
    }










    /**
     * The main-process logger of the preload script, so renderer messages land in the same log
     * file as the main process. Unlike `ipc` it has no `?.`: the old code read `window.api.logger`
     * directly and threw outside Electron, and the bridge keeps that behaviour.
     */
    public get logger(): Window[ 'api' ][ 'logger' ] {
        return window.api.logger;
    }

}
