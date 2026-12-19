/**
 * Fails when Angular code outside the Electron bridge touches Electron directly: `window.api`,
 * `require( 'electron' )`, `ipcRenderer` or `@electron/remote`. All of it must go through
 * IpcService, which is the only user of src/app/core/electron-bridge.ts. That keeps a later move
 * to another shell (for example Tauri) down to rewriting the bridge and the main process.
 *
 * Files that still break the rule are listed in tools/electron-bridge-allowlist.txt so the check
 * passes today. Each entry also holds the number of offending lines in that file. That number may
 * only shrink, so a listed file cannot add new direct calls. The check also fails when a listed
 * file no longer offends, so the entry gets removed together with the fix.
 *
 * Run from the repository root: node tools/electron-bridge-check.mjs
 * Or: npm run check:electron-bridge
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const sourceFolder = path.join( repositoryRoot, 'src/app' );
const allowlistPath = path.join( repositoryRoot, 'tools/electron-bridge-allowlist.txt' );
const bridgeFile = 'src/app/core/electron-bridge.ts';
const bridgeUserFile = 'src/app/ipc.service.ts';
/** A static or dynamic import of the bridge: `from './core/electron-bridge'`, `import( ... )`. */
const bridgeImportPattern = /(?:from\s+|import\s*\(\s*)['"][^'"]*electron-bridge['"]/;

/**
 * What counts as a direct Electron call. Sample offending lines, made up:
 *   window.api.ipc.send( 'tick' );
 *   window?.api.ipc.send( 'tick' );
 *   ( window as any ).api.ipc.send( 'tick' );
 *   ( <any>window ).api.ipc.send( 'tick' );
 *   ( self as any ).api.ipc.send( 'tick' );
 *   globalThis.api.ipc.send( 'tick' );
 *   window[ 'api' ].ipc.send( 'tick' );
 *   const { api } = window;
 *
 * A cast split across several lines is not caught; the line-by-line scan can't see it.
 *   const { ipcRenderer } = require( 'electron' );
 *   import { getCurrentWindow } from '@electron/remote';
 */
const forbiddenPatterns = [
    /\b(?:window|self|globalThis)\s*\??\.\s*api\b/,
    /\(\s*(?:window|self|globalThis)\s+as\s+[\w<>[\]]+\s*\)\s*\??\.\s*api\b/,
    /<\s*\w+\s*>\s*(?:window|self|globalThis)\s*\)\s*\??\.\s*api\b/,
    /\b(?:window|self|globalThis)\s*\[\s*['"`]api['"`]\s*\]/,
    /\{[^}]*\bapi\b[^}]*\}\s*=\s*(?:window|self|globalThis)\b/,
    /require\(\s*['"]electron['"]\s*\)/,
    /\bipcRenderer\b/,
    /@electron\/remote/,
];

/**
 * Lists every TypeScript file below a folder, except specs, as repository-relative paths with
 * forward slashes.
 *
 * @param folder The absolute folder to walk.
 */
function listSourceFiles( folder ) {
    const found = [];
    for ( const entry of fs.readdirSync( folder, { withFileTypes: true } ) ) {
        const fullPath = path.join( folder, entry.name );
        if ( entry.isDirectory() ) {
            found.push( ...listSourceFiles( fullPath ) );
        } else if ( entry.name.endsWith( '.ts' ) && !entry.name.endsWith( '.spec.ts' ) ) {
            found.push( path.relative( repositoryRoot, fullPath ).split( path.sep ).join( '/' ) );
        }
    }
    return found;
}










/**
 * Returns the 1-based numbers of the lines in a file that match a forbidden pattern.
 *
 * @param relativePath The repository-relative path of the file to scan.
 */
function findOffendingLines( relativePath ) {
    const lines = fs.readFileSync( path.join( repositoryRoot, relativePath ), 'utf8' ).split( /\r?\n/ );
    const offending = [];
    lines.forEach( ( line, index ) => {
        if ( forbiddenPatterns.some( pattern => pattern.test( line ) ) ) {
            offending.push( index + 1 );
        }
    } );
    return offending;
}










/**
 * Maps each allowlisted file to the number of offending lines it may still have. A line looks
 * like "src/app/example.component.ts 3"; a line with no number allows none.
 */
const allowedCountByFile = new Map();
fs.readFileSync( allowlistPath, 'utf8' )
    .split( /\r?\n/ )
    .map( line => line.trim() )
    .filter( line => line.length > 0 && !line.startsWith( '#' ) )
    .forEach( line => {
        const [ relativePath, countText ] = line.split( /\s+/ );
        allowedCountByFile.set( relativePath, Number( countText ?? 0 ) );
    } );

const problems = [];
const hints = [];
const offendersByFile = new Map();
for ( const relativePath of listSourceFiles( sourceFolder ) ) {
    if ( relativePath === bridgeFile ) {
        continue;
    }
    const sourceText = fs.readFileSync( path.join( repositoryRoot, relativePath ), 'utf8' );
    if ( relativePath !== bridgeUserFile && bridgeImportPattern.test( sourceText ) ) {
        problems.push( `${relativePath} imports the Electron bridge. Only ${bridgeUserFile} may; use IpcService.` );
    }
    const offending = findOffendingLines( relativePath );
    if ( offending.length > 0 ) {
        offendersByFile.set( relativePath, offending );
    }
}

for ( const [ relativePath, offending ] of offendersByFile ) {
    if ( !allowedCountByFile.has( relativePath ) ) {
        problems.push( `${relativePath}:${offending.join( ',' )} touches Electron directly. Go through IpcService.` );
    } else if ( offending.length > allowedCountByFile.get( relativePath ) ) {
        problems.push( `${relativePath}:${offending.join( ',' )} has ${offending.length} direct Electron lines, ` +
            `the allowlist allows ${allowedCountByFile.get( relativePath )}. Go through IpcService.` );
    } else if ( offending.length < allowedCountByFile.get( relativePath ) ) {
        hints.push( `${relativePath} is down to ${offending.length} direct Electron lines. Lower its number in ` +
            'tools/electron-bridge-allowlist.txt.' );
    }
}
for ( const relativePath of allowedCountByFile.keys() ) {
    if ( !offendersByFile.has( relativePath ) ) {
        problems.push( `${relativePath} is on the allowlist but no longer offends. Remove it from tools/electron-bridge-allowlist.txt.` );
    }
}

if ( problems.length > 0 ) {
    console.error( problems.join( '\n' ) );
    process.exit( 1 );
}
hints.forEach( hint => console.log( hint ) );
console.log( `Electron bridge check passed. ${allowedCountByFile.size} file(s) still on the allowlist.` );
