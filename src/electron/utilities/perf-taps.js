// The timing side of perf.js.  Release and Pre-release builds delete this
// file; it's only loaded when Nag is started with --perf.
//
// Every process keeps running totals per tap name and sends them to the main
// process every 5 seconds.  The main process writes perf-report.json to the
// user data folder every 10 seconds, with those totals and each process's CPU
// time.  Totals are cumulative, so compare two reports to see a rate, or divide
// by uptimeSeconds for the average since start.
//
// Besides timings, a process can register counts to read (perf.sample).  They are
// read when a process reports, never per frame. A window reads them every 5 seconds. The main
// process reads them every 10 seconds, when it writes the report. They are reported as last,
// average and highest.

const { performance } = require( 'perf_hooks' );

/** @type {Record<string, {count: number, totalMs: number, maxMs: number}>} */
const stats = {};

function now() {
    return performance.now();
}

/**
 * Adds the time since start to the named tap.
 * 
 * @param {string} name The tap name.
 * @param {number} start The perf.now() value when the work started.
 * @param {number} [sampling] For taps only recorded on 1 call in N: scales the count and time by N.
 */
function record( name, start, sampling = 1 ) {
    const ms = performance.now() - start;
    const s = stats[ name ] ?? ( stats[ name ] = { count: 0, totalMs: 0, maxMs: 0 } );
    s.count += sampling;
    s.totalMs += ms * sampling;
    if ( ms > s.maxMs ) {
        s.maxMs = ms;
    }
}










/** @type {Record<string, {last: number, sum: number, samples: number, max: number}>} */
const gauges = {};

/** @type {Array<{name: string, read: () => number}>} */
const samplers = [];

/**
 * Registers a count to read with each report (every 5 seconds in a window), e.g. DOM nodes.
 *
 * @param {string} name The gauge name.
 * @param {() => number} read Returns the current count.
 */
function sample( name, read ) {
    samplers.push( { name, read } );
}










/** @type {Record<string, any>} */
const notes = {};

/**
 * Keeps a value for the report as it is, e.g. the size of a lookup table.  A later note with the
 * same name replaces the earlier one.
 *
 * @param {string} name The note name.
 * @param {number|Record<string, number>} value A count, or an object of counts.
 */
function note( name, value ) {
    notes[ name ] = value;
}










/** Reads every registered count and folds it into the gauges. */
function readGauges() {
    samplers.forEach( sampler => {
        let value = 0;
        try {
            value = sampler.read();
        } catch {
            // A count that can't be read right now is skipped, not fatal to the report.
            return;
        }
        if ( typeof value !== 'number' || Number.isNaN( value ) ) {
            // One bad reading would turn the sum into NaN, which the report writes as null.
            return;
        }
        const gauge = gauges[ sampler.name ] ?? ( gauges[ sampler.name ] = { last: 0, sum: 0, samples: 0, max: 0 } );
        gauge.last = value;
        gauge.sum += value;
        gauge.samples++;
        if ( value > gauge.max ) {
            gauge.max = value;
        }
    } );
}









function wrap( name, fn ) {
    return function ( ...args ) {
        const t = performance.now();
        try {
            return fn.apply( this, args );
        } finally {
            record( name, t );
        }
    };
}










/** @type {Record<string, number>} Each window's number among its page's windows. */
const ordinals = {};

/** @type {Record<string, number>} How many windows of each page have been numbered. */
const pageCounts = {};










/**
 * Names a window by its page and its number, e.g. "log-watcher #1" or "main window #2".
 * Never uses the character's name or the url, so the report can be shared.
 *
 * @param {string} url The window's url.
 * @param {number} windowId The window's web contents id, so its number stays the same.
 */
function labelOf( url, windowId ) {
    try {
        const u = new URL( url );
        // Angular windows share one page and differ by route, so they are numbered like the others.
        const page = u.hash.startsWith( '#/' ) ? 'main window' : u.pathname.split( '/' ).pop().replace( /\.html$/, '' );
        // A window can change page (about:blank, then its real one), so the key has both.
        const ordinalKey = `${windowId}:${page}`;
        if ( ordinals[ ordinalKey ] === undefined ) {
            pageCounts[ page ] = ( pageCounts[ page ] ?? 0 ) + 1;
            ordinals[ ordinalKey ] = pageCounts[ page ];
        }
        return `${page} #${ordinals[ ordinalKey ]}`;
    } catch {
        // The url can hold a path or a character name, so it is never copied into the report.
        return 'window';
    }
}









function startCollector() {
    const { app, ipcMain, webContents } = require( 'electron' );
    const fs = require( 'fs' );
    const path = require( 'path' );

    /** @type {Record<number, {label: string, pid: number, stats: object}>} */
    const reports = {};

    ipcMain.on( 'perf:report', ( event, data ) => {
        reports[ event.sender.id ] = {
            label: labelOf( event.sender.getURL(), event.sender.id ),
            pid: event.sender.getOSProcessId(),
            stats: data.stats,
            gauges: data.gauges ?? {},
            notes: data.notes ?? {},
        };
    } );

    const write = () => {
        const labels = {};
        webContents.getAllWebContents().forEach( wc => {
            labels[ wc.getOSProcessId() ] = labelOf( wc.getURL(), wc.id );
        } );

        readGauges();

        const report = {
            generatedAt: new Date().toISOString(),
            uptimeSeconds: Math.round( process.uptime() ),
            version: app.getVersion(),
            processes: app.getAppMetrics().map( m => ( {
                pid: m.pid,
                type: m.type,
                label: m.type === 'Browser' ? 'main process' : labels[ m.pid ] ?? m.type,
                cpuSeconds: m.cpu.cumulativeCPUUsage,
            } ) ),
            taps: [ { label: 'main process', pid: process.pid, stats, gauges, notes }, ...Object.values( reports ) ],
        };

        fs.writeFile( path.join( app.getPath( 'userData' ), 'perf-report.json' ), JSON.stringify( report, null, 2 ), () => { } );
    };

    app.whenReady().then( () => setInterval( write, 10000 ) );
}









function startReporter() {
    const { ipcRenderer } = require( 'electron' );
    setInterval( () => {
        readGauges();
        ipcRenderer.send( 'perf:report', { stats, gauges, notes } );
    }, 5000 );
}

if ( process.type === 'browser' ) {
    startCollector();
} else {
    startReporter();
}

module.exports = { enabled: true, now, record, wrap, sample, note };
