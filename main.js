// TODO: Fix coords being saved in package triggers. Byun 's tank rota.
// TODO: Quickshare lists are still sharing the position information.
// TODO: Fix the enternally repeating update modal, should not be repeatedly adding new modals or when the user chooses no, only ask again after nag restarts.

import log from "electron-log";
import perf from "./src/electron/utilities/perf.js";
log.transports.file.level = 'debug';
const origLog = console.log;
console.log = ( ...args ) => {
    origLog( ...args );
    log.info( ...args );
};

log.info( 'Logging initialized' );

let storeReadFailureShown = false;

/**
 * Tells the user a data file could not be read and exits, so the file is never replaced with
 * defaults.
 *
 * @param {any} err The error to check.
 * @returns {boolean} Returns true if the error was a data file read failure and the app is exiting.
 */
function handleStoreReadFailure( err ) {
    if ( err?.name !== 'StoreReadError' ) {
        return false;
    }

    if ( !storeReadFailureShown ) {
        storeReadFailureShown = true;
        dialog.showErrorBox(
            'Nag could not read its data',
            `Nag could not read this file (${err.code || 'unknown error'}):\n\n${err.filePath}\n\n` +
            'Nag closed so your data is not overwritten. Check that the file is not locked or blocked, for example by antivirus, then start Nag again.'
        );
    }

    app.exit( 1 );
    return true;
}

process.on( 'uncaughtException', ( err ) => {
    console.error( 'Uncaught Exception:', err );
    log.error( 'Uncaught Exception:', err );
    handleStoreReadFailure( err );
} );

process.on( 'unhandledRejection', ( reason ) => {
    console.error( 'Unhandled Rejection:', reason );
    log.error( 'Unhandled Rejection:', reason );
    handleStoreReadFailure( reason );
} );

import { app, BrowserWindow, ipcMain, protocol, session, screen, Tray, Menu, globalShortcut, clipboard, shell, dialog } from "electron";
import * as url from "url";
import * as path from "path";

import unhandled from "electron-unhandled";

import UserPreferencesStore from "./src/electron/data/user-preferences.js";
import DkpDatabaseStore from "./src/electron/data/dkp-database.js";
import TriggerDatabaseStore from "./src/electron/data/trigger-database.js";
import OverlayDatabaseStore from "./src/electron/data/overlay-database.js";
import ForwardRef from "./src/electron/forward-ref.js";
import WindowManager from "./src/electron/window-manager.js";
import CharacterDatabaseStore from "./src/electron/data/character-database.js";
import LogBootstrapper from "./src/electron/log-bootstrap.js";
import GameResources from "./src/electron/data/game-resources.js";
import PushRecapStore from './src/electron/data/push-recap-store.js';
import PushScanService from './src/electron/data/push-scan.js';
import FilesDatabaseStore from "./src/electron/data/files-database.js";
import GinaImporter from "./src/electron/gina-importer.js";
import RollTracker from "./src/electron/roll-tracker.js";
import ShareFile from './src/electron/utilities/share-file.js';
import FileShareOrigin from './src/electron/utilities/file-share-origin.js';
import { showSplashWindow, closeSplashWindow, closeSplashWindowAndRunPendingCallback, closeSplashWindowWhenShownLongEnough } from './src/electron/utilities/splash-window.js';

import {
  IpcMessage,
  Progress,
  ScheduledTask,
  LogMaintenanceRules,
  Version,
  WinInfo,
  LogMaintenancePlanTypes
} from "./src/electron/data/models/common.js";

import { LogFileLocation } from "./src/electron/data/log-file-location.js";
import * as VerifiedPlayersStore from "./src/electron/data/verified-players.js";

import cronParser from "cron-parser";
import { DateUtilities } from "./src/electron/utilities/dates.js";
import CombatDatabase from "./src/electron/data/combat-database.js";
import activeWindow from "active-win";
import { createHash as hasher } from "crypto";

import { fileURLToPath } from 'url';

// Fixed: CommonJS interop for electron-updater
import pkg from "electron-updater";
const { autoUpdater, updaterSignal } = pkg;

const __filename = fileURLToPath( import.meta.url );
const __dirname = path.dirname( __filename );

/** @type {BrowserWindow} */
var mainWindow, logWatcherWindow, testWindow;
var enableDevMode = false;
/**
 * True from the creation of the main window until its first show, when the window was maximized at
 * the last quit.
 */
let isMaximizePending = false;
/**
 * True once the main window has finished loading and may be shown. A second launch must not show
 * the window before that, because it would appear blank.
 */
let mainWindowReadyToShow = false;
/**
 * The time between two update checks. New releases are rare and Nag also checks at each start,
 * so more frequent checks only add network traffic.
 */
const updateCheckInterval = 4 * 60 * 60 * 1000;
/** @type {NodeJS.Timeout | undefined} The id of the timer that periodically checks for updates. */
let updateCheckTimerId = undefined;
const winManager = new WindowManager(__dirname);
const userPreferences = new UserPreferencesStore( {} );
const dkpDatabase = new DkpDatabaseStore();
const triggerDatabase = new TriggerDatabaseStore();
const overlayDatabase = new OverlayDatabaseStore();
const characterDatabase = new CharacterDatabaseStore();
const logBootstrap = new LogBootstrapper();
const gameResources = new GameResources();
const pushRecapStore = new PushRecapStore( app.getPath( 'userData' ) );
const pushScanService = new PushScanService( app.getPath( 'userData' ), characterDatabase, userPreferences );
pushScanService.setResultsListener( results => pushRecapStore.refresh( results ).catch( error => log.error( 'Could not refresh the saved push recaps.', error ) ) );
const fileDatabase = new FilesDatabaseStore();
const ginaImporter = new GinaImporter();
const rollTracker = new RollTracker();
// const verifiedPlayersDatabase = new VerifiedPlayersStore();
const combatDatabase = new CombatDatabase();
/** @type {Tray} */
var trayMenu = null;
/** @type {string | undefined} */
var combatParseCharacterId = undefined;
autoUpdater.logger = log;
/** @type {number | undefined} */
var nagProcessId = undefined;
const allowMultipleInstances = false;
const fs = await import( 'fs' );
// A portable exe cannot replace itself, and portable and test builds ship without app-update.yml,
// so there is nothing to check against.
let doUpdateCheck = !process.env.PORTABLE_EXECUTABLE_DIR && fs.existsSync( path.join( process.resourcesPath, 'app-update.yml' ) );

if ( !doUpdateCheck ) {
    log.info( 'Update check disabled: this is a portable build or app-update.yml is missing.' );
}


const configRootPath = path.join( __dirname, 'config.json' );

const config = JSON.parse( fs.readFileSync( configRootPath, 'utf-8' ) );

import remoteMain from '@electron/remote/main/index.js';
remoteMain.initialize();

unhandled( {
    logger: log.error,
    showDialog: false,
} );

app.isDev = () => enableDevMode === true && process.defaultApp === true;

/**
 * Shows the main window. The first show also maximizes a window that was maximized at the last
 * quit. This waits for the show, because BrowserWindow.maximize() also shows a hidden window.
 */
function showMainWindow() {
    if ( isMaximizePending ) {
        isMaximizePending = false;
        mainWindow.maximize();
    }
    mainWindow.show();
}










/**
 * Returns the main window bounds to save. A maximized or minimized window gives the bounds that it
 * goes back to, so these states do not replace the normal size.
 *
 * @returns {Electron.Rectangle} The bounds to save.
 */
function getMainWindowBoundsToSave() {
    if ( mainWindow.isMaximized() || mainWindow.isMinimized() ) {
        return mainWindow.getNormalBounds();
    }
    return mainWindow.getBounds();
}










/**
 * Creates a tray menu for the application.
 * 
 * @returns Returns the new application tray menu.
 */
function createTray() {
    let appTrayMenu = new Tray( path.join( __dirname, "Nag.ico" ) );
    const contextMenu = Menu.buildFromTemplate( [
        {
            label: 'Show', click: function () {
                showMainWindow();
            }
        },
        {
            label: 'Exit', click: function () {
                app.isQuiting = true;
                app.quit();
            }
        }
    ] );

    appTrayMenu.on( 'double-click', function ( event ) {
        showMainWindow();
    } );

    appTrayMenu.setToolTip( 'Nag' );
    appTrayMenu.setContextMenu( contextMenu );

    return appTrayMenu;
}

const checkForUpdates = () => {
    if ( !doUpdateCheck ) {
        return;
    }
    
    autoUpdater.allowPrerelease = userPreferences.allowPrerelease;
    autoUpdater.checkForUpdates();
}

const getDefaultMainWindowBounds = () => {
    let nagBounds = {
        width: 0,
        height: 0,
        x: 0,
        y: 0,
    };
    const screenBounds = screen.getPrimaryDisplay().workArea;

    // Set the window to be a natural size for their monitor.
    const maxWidth = Math.min( screenBounds.width * 0.8, 1100 );
    const maxHeight = Math.min( screenBounds.height * 0.8, 900 );
    nagBounds.width = Math.max( Math.min( screenBounds.width, 800 ), maxWidth );
    nagBounds.height = Math.max( Math.min( screenBounds.height, 600 ), maxHeight );

    // Position the window in the center of the screen.
    nagBounds.x = Math.floor( ( screenBounds.width - nagBounds.width ) / 2 );
    nagBounds.y = Math.floor( ( screenBounds.height - nagBounds.height ) / 2 );

    return nagBounds;
}










/**
 * Tells whether the title bar of a window is on a screen, so the window can be grabbed and moved.
 * Only the top strip is tested, not the whole rectangle: the window is frameless, so a window
 * whose body is on a screen but whose title bar is above it (for example its upper monitor was
 * unplugged) could never be dragged back. A window on any monitor, including ones with negative
 * coordinates, is kept.
 * @param {Electron.Rectangle} windowBounds The window rectangle to test.
 * @param {Electron.Display[]} displays The displays to test against, using their work areas.
 * @returns {boolean} True when the title bar strip overlaps a work area enough to grab.
 */
function isWindowReachableOnAnyDisplay( windowBounds, displays ) {
    // The strip is taller than a title bar so it covers the grab area.
    const titleBarStripHeight = 50;
    // A window saved maximized has bounds a few pixels above the work area (for example y = -8),
    // which leaves a little under the full strip visible. 30 px still counts as grabbable.
    const minimumVisibleStripHeight = 30;
    const minimumVisibleStripWidth = 100;
    const stripHeight = Math.min( titleBarStripHeight, windowBounds.height );

    return displays.some( display => {
        const area = display.workArea;
        const overlapWidth = Math.min( windowBounds.x + windowBounds.width, area.x + area.width ) - Math.max( windowBounds.x, area.x );
        const overlapHeight = Math.min( windowBounds.y + stripHeight, area.y + area.height ) - Math.max( windowBounds.y, area.y );

        return overlapWidth >= minimumVisibleStripWidth && overlapHeight >= minimumVisibleStripHeight;
    } );
}










function createWindow() {
    let nagBounds = {
        width: userPreferences.windowWidth,
        height: userPreferences.windowHeight,
        x: userPreferences.windowX,
        y: userPreferences.windowY,
    };

    // If the nag window bounds any of the dimensions are undefined or less than 100, then we need to reset the bounds.
    let widthInvalid = nagBounds.width == null || nagBounds.width < 100;
    let heightInvalid = nagBounds.height == null || nagBounds.height < 100;
    // Negative x/y are valid: monitors left of or above the primary have negative coordinates.
    // The reachability check below judges the position.
    const xInvalid = !Number.isFinite( nagBounds.x );
    const yInvalid = !Number.isFinite( nagBounds.y );
    if ( widthInvalid || heightInvalid || xInvalid || yInvalid ) {
        log.warn( '[main:createWindow] Main window bounds are invalid. Resetting window bounds.' );
        nagBounds = getDefaultMainWindowBounds();
    }

    // If the main window cannot be grabbed on any screen (for example its monitor was unplugged),
    // then we need to reset the bounds.
    if ( !isWindowReachableOnAnyDisplay( nagBounds, screen.getAllDisplays() ) ) {
        log.warn( '[main:createWindow] Main window is out of bounds. Resetting window bounds.' );
        nagBounds = getDefaultMainWindowBounds();
    }

    mainWindow = new BrowserWindow( {
        width: nagBounds.width,
        height: nagBounds.height,
        x: nagBounds.x,
        y: nagBounds.y,
        //   transparent: true,
        frame: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            devTools: app.isDev(),
            sandbox: false,
            preload: path.join( __dirname, '/src/electron/preloaders/main.js' ),
        },
        show: false,
    } );

    remoteMain.enable( mainWindow.webContents );

    isMaximizePending = userPreferences.windowMaximized;

    mainWindow.setBackgroundColor( '#1a1a1a' );

    trayMenu = createTray();

    let mainUrl = new url.URL( `file://${path.join( __dirname, `/dist/index.html` )}` );
    mainWindow.loadURL( mainUrl.toString() );

    // Open the DevTools.
    if ( app.isDev() ) {
        mainWindow.webContents.openDevTools( { mode: 'undocked' } );
    }

    mainWindow.on( 'closed', function () {
        closeSplashWindow();
        mainWindow = null;
    } );

    mainWindow.on( 'close', async () => {
        winManager.unload();
        await logBootstrap.unload();
    } );

    mainWindow.on( 'resize', function ( e ) {
        const bounds = getMainWindowBoundsToSave();
        userPreferences.windowWidth = bounds.width;
        userPreferences.windowHeight = bounds.height;
    } );

    mainWindow.on( 'move', function () {
        const bounds = getMainWindowBoundsToSave();
        userPreferences.windowX = bounds.x;
        userPreferences.windowY = bounds.y;
    } );

    // The title bar button must also follow a double-click on the title bar and Windows snap.
    mainWindow.on( 'maximize', () => {
        userPreferences.windowMaximized = true;
        mainWindow.webContents.send( 'app:maximize:changed', true );
    } );
    mainWindow.on( 'unmaximize', () => {
        userPreferences.windowMaximized = false;
        mainWindow.webContents.send( 'app:maximize:changed', false );
    } );

    mainWindow.webContents.once( 'dom-ready', () => {
        sendTick();
        checkForUpdates();
        updateCheckTimerId = setInterval( () => {
            checkForUpdates();
        }, updateCheckInterval );

        // TODO: Remove this in a few versions.
        let overlays = overlayDatabase.getAll();
        overlays.forEach( overlay => {
            mainWindow.webContents.send( 'color:darken', { overlayId: overlay.overlayId, color: overlay.timerColor } );
        } );

        checkCombatGroups();
    } );

    // A load failure or crash while the splash waits out its minimum time must not leave the main
    // window hidden: the splash closes and the pending "show the main window" step runs now, so the
    // user sees the failed window instead of nothing. Electron can still fire ready-to-show after a
    // failed load; that second call finds no splash and simply runs.
    mainWindow.webContents.on( 'did-fail-load', ( event, errorCode, errorDescription, validatedUrl, isMainFrame ) => {
        if ( isMainFrame ) {
            closeSplashWindowAndRunPendingCallback();
        }
    } );
    mainWindow.webContents.once( 'render-process-gone', () => {
        closeSplashWindowAndRunPendingCallback();
    } );

    mainWindow.once( 'ready-to-show', () => {
        // The main window appears as the splash closes, so the two never overlap. Nag keeps
        // loading in the background meanwhile; only the window waits.
        closeSplashWindowWhenShownLongEnough( () => {
            if ( !mainWindow || mainWindow.isDestroyed() ) {
                return;
            }

            mainWindowReadyToShow = true;
            if ( !userPreferences.minimizeToTrayOnLoad ) {
                showMainWindow();
            }
        } );
    } );

    if ( userPreferences.setup ) {
        // Set the last viewed version to the current version.
        userPreferences.lastViewedUpdateNotes = app.getVersion();
        // A brand-new profile has no old FCT or combat group styles to migrate. Without this the
        // migration dialog would appear on the second launch, once `setup` is no longer true.
        userPreferences.askForCombatGroupMigrations = false;
    }
    
};

app.commandLine.appendSwitch( 'enable-speech-dispatcher' );

app.on( 'before-quit', async () => {
    closeSplashWindow();
    pushRecapStore.flushSync();
    pushScanService.shutdown();
    trayMenu.destroy();
    trayMenu = null;
} );

app.on( 'child-process-gone', ( event, details ) => {
    log.info( '[main:child-process-gone] Child process gone.', details );
} );

// Websites Nag's own pages link to (target="_blank"); these open in the user's
// browser.
const externalLinkOrigins = [ 'https://spells.eqresource.com', 'https://guildantix.github.io' ];

// Nag's windows only ever load pages from Nag itself (via loadURL), so links
// in trigger or package text must not open new windows or navigate a window
// away from Nag.
app.on( 'web-contents-created', ( event, contents ) => {
    contents.setWindowOpenHandler( ( { url } ) => {
        let origin = null;
        try {
            origin = new URL( url ).origin;
        } catch { }
        if ( externalLinkOrigins.includes( origin ) ) {
            shell.openExternal( url );
        } else {
            log.warn( `[main:web-contents-created] Blocked opening a window: ${url}` );
        }
        return { action: 'deny' };
    } );
    contents.on( 'will-navigate', ( e, url ) => {
        log.warn( `[main:web-contents-created] Blocked navigation: ${url}` );
        e.preventDefault();
    } );
} );

// Deprecated: This event is superceded by the child-process-gone event which contains more information about why the child process disappeared. It isn't always because it crashed. The killed boolean can be replaced by checking reason === 'killed' when you switch to that event.
// app.on('gpu-process-crashed', (event, killed) => {

const registerDevToolsShortcut = () => {
    globalShortcut.register( 'CommandOrControl+Shift+D', function () {
        
        const focusedWindow = BrowserWindow.getFocusedWindow();

        if ( focusedWindow ) {
            if ( focusedWindow?.webContents.isDevToolsOpened() ) {
                focusedWindow.webContents.closeDevTools();
            } else {
                focusedWindow.webContents.openDevTools();
            }
        }

    } );
};

const checkCombatGroups = () => {
    if ( overlayDatabase.getCombatGroups().length === 0 ) {
        if ( userPreferences.askForCombatGroupMigrations && !userPreferences.setup ) {
            mainWindow.webContents.send( 'ask_combat_group_migration', userPreferences.fctStyles?.fctDmgInStyle != null );
        }
    }
};

// --========================--
// --== App Initialization ==--
// --========================--

if ( process.argv?.includes( '--no-trigger-prefilter' ) ) {
    process.env.NAG_NO_TRIGGER_PREFILTER = '1';
}

if ( process.argv?.includes( '--no-trigger-gate' ) ) {
    process.env.NAG_NO_TRIGGER_GATE = '1';
}

if ( process.argv?.length > 1 && process.argv.includes( '--no-gpu' ) ) {
    
    log.info( '[main:app-initialization] Disabling hardware acceleration. --no-gpu' );

    app.disableHardwareAcceleration();
    app.commandLine.appendSwitch( "disable-software-rasterizer" );

}

// enable dev mode with --dev; NAG_DEV=0 turns it off when running from source
// (the performance test uses this, since dev mode opens DevTools windows).
const runningLocal = process.defaultApp === true;
if ( process.env.NAG_DEV !== '0' && ( runningLocal || ( process.argv?.length > 1 && process.argv.includes( '--dev' ) ) ) ) {
    enableDevMode = true;
    console.log( '[main:app-initialization] Running in development mode.' );
}

const bootstrapApp = () => {

    app.whenReady().then( () => {

        // Shown first, before any startup work, so a slow start never looks like a frozen PC.
        // Skipped when Nag starts minimized to the tray, where no window is expected.
        if ( !userPreferences.minimizeToTrayOnLoad ) {
            showSplashWindow();
        }

        winManager.onReady();
        for ( const displayEvent of [ 'display-metrics-changed', 'display-added', 'display-removed' ] ) {
            screen.on( displayEvent, ( e, display ) => {
                if ( userPreferences.enableCheckWindowPosition === true ) {
                    log.info( `[main:${displayEvent}] Scheduling overlay position checks.`, display?.id, display?.bounds );
                    winManager.scheduleOverlayPositionCheck();
                }
            } );
        }
        // There is a branch that attempts to migrate away from this interceptor: feature/migrate-interceptor-gross
        protocol.interceptFileProtocol( 'file', ( req, callback ) => {
            let filePath = new url.URL( req.url ).pathname;
            
            if ( !filePath.match( /electron/ ) ) {
                if ( process.platform === 'win32' ) {
    
                    if ( filePath.match( /^\/[A-Za-z]:/ ) ) {
                        // If it begins with a slash, remove it.
                        filePath = filePath.slice( 1 );
                    }
    
                    if ( filePath.match( /^[A-Za-z]:\/(css|img|js|fonts)/ ) ) {
                        filePath = path.join( app.getAppPath(), 'dist', filePath.slice( 3 ) );
    
                    } else if ( filePath.match( /^[A-Za-z]:\/.*\.(js|css|png|jpeg|jpg|ico|svg|woff|woff2|ttf|webp)$/ ) ) {
                        // case of "vue-cli-service build --mode development"
                        filePath = path.join( app.getAppPath(), 'dist', filePath.slice( 3 ) );
                    }
    
                } else {
    
                    if ( filePath.match( /^\/(css|img|js)/ ) ) {
                        filePath = path.join( app.getAppPath(), 'dist', filePath.slice( 1 ) );
                    } else if ( filePath.match( /^\/[^/\\]+?\.(js|css|png|jpeg|jpg|ico|svg)$/ ) ) {
                        // case of "vue-cli-service build --mode development"
                        filePath = path.join( app.getAppPath(), 'dist', filePath.slice( 1 ) );
                    }
    
                }
            }
    
            if ( !app.isDev() && !filePath.match( /\.png$/i ) ) {
                log.info( '[main:interceptFileProtocol] Intercepted file protocol.', {
                    req: req,
                    filePath: filePath,
                    normalizedFilePath: path.normalize( filePath ),
                    appPath: app.getAppPath(),
                } );
            }

            callback( path.normalize( filePath ).replace( /%20/g, ' ' ) );
        } );
        createWindow();

        if ( enableDevMode === true && process.defaultApp === true ) {
            // If we're running in dev mode, then we need to register the global shortcut
            // to open the dev tools.
            registerDevToolsShortcut();
        }

        setTimeout( checkActiveWindow, 100 );

    } );
    
}










/** A share file path, from the command line, that has not been sent to the main window yet. */
let pendingSharePath = ShareFile.findShareFileArg( process.argv );
/** True once the main window's Angular app is ready to receive a share file path. */
let shareFileRendererReady = false;

/**
 * Sends the pending share file path to the main window, once the window is ready.
 */
function sendPendingSharePath() {
    if ( pendingSharePath && shareFileRendererReady && mainWindow && !mainWindow.isDestroyed() ) {
        mainWindow.webContents.send( 'fileshare:open-path', pendingSharePath );
        pendingSharePath = null;
    }
}

// Using the instance lock we can prevent multiple Nag instances from opening.
const instanceLock = allowMultipleInstances || app.requestSingleInstanceLock();

if ( !allowMultipleInstances && !instanceLock ) {
    app.quit();
    console.log( '[main:app-initialization] App is already running. Exiting.' );
} else {

    if ( !allowMultipleInstances ) {
        app.on( 'second-instance', ( event, argv, workingDir, addtnlData ) => {

            // Before ready-to-show the splash is already on screen, and showing the main window now
            // would only show it blank.
            if ( mainWindow && mainWindowReadyToShow ) {
                // If the main window has been loaded, then let's make sure that 
                // appears for the user so they don't think Nag isn't running.

                if ( mainWindow.isMinimized() ) {
                    mainWindow.restore();
                }

                mainWindow.setAlwaysOnTop( true );
                showMainWindow();
                mainWindow.setAlwaysOnTop( false );
                mainWindow.focus();

            }

            const sharePath = ShareFile.findShareFileArg( argv );
            if ( sharePath ) {
                pendingSharePath = sharePath;
                sendPendingSharePath();
            }
        } );
    }

    bootstrapApp();
}

app.on( 'window-all-closed', function () {
    if ( process.platform !== 'darwin' ) app.quit()
} );

app.on( 'activate', function () {
    if ( mainWindow === null ) createWindow()
} );

ipcMain.handle( 'app:register-combat-parser', ( event, characterId ) => {
    if ( combatParseCharacterId == undefined ) {
        combatParseCharacterId = characterId;
    }

    return combatParseCharacterId;
} );

ipcMain.on( 'app:unregister-combat-parser', ( event, characterId ) => {
    if ( combatParseCharacterId === characterId ) {
        combatParseCharacterId = undefined;
    }
} );

// TODO: Remove this in a few versions.
ipcMain.on( `color:darken`, ( e, data ) => {
    let overlay = overlayDatabase.find( data.overlayId );
    overlay.timerBackgroundColor = data.color;
    overlayDatabase.update( overlay );
} );

/** @type {string[]} */
let errorHashes = [];

ipcMain.on( 'app:clear-log-history', ( event ) => {
    errorHashes = [];
} );

/**
 * Sends the error to the user.
 * 
 * @param {any} data The error data.
 * @param {boolean|undefined} present If true, the user should be presented with the error.
 */
const appLogException = ( data, present ) => {
    let eid = ( data?.source ?? 'unknown' ) + ( data?.error?.message ?? data?.message ?? 'Unknown Error' ) + ( data?.error?.stack ?? '' );
    let hash = hasher( 'sha1' ).update( eid ).digest( 'base64' );
    if ( errorHashes.includes( hash ) ) {
        return;
    } else {
        errorHashes.push( hash );
    }
    
    let error = {
        label: 'System Error:',
        message: '',
        timestamp: new Date(),
        payload: null,
        present: present === true,
        hash: hash,
    };

    if ( data?.source === 'log-watcher.js' ) {
        log.error( data.error,
            '\r\n						  [error] (log entry)  "' + data.logEntry + '"',
            '\r\n						  [error] (simulating) ' + ( data.simulating ? 'true' : 'false' ),
            '\r\n						  [error] (pad time)   ' + data.padTime );
        
        error.label = 'Log Watcher Error:';
        error.message = data?.error?.message ?? 'Unexpected Error';
        error.payload = data?.error;
        
    } else if ( data?.source === 'renderer.js' && data?.fctModel ) {
        log.error( data.error,
            '\r\n						  [error] (fct model)  ' + JSON.stringify( data.fctModel ),
            '\r\n						  [error] (overlay id) ' + data.overlayId );
        
        error.label = 'Renderer FCT Error:';
        error.message = data?.error?.message ?? 'Unexpected Error';
        error.payload = data?.error;
        
    } else if ( data?.source === 'renderer.js' && data?.overlayComponent ) {
        log.error( data.error,
            '\r\n						  [error] (overlay component)  ' + JSON.stringify( data.overlayComponent ),
            '\r\n						  [error] (overlay id)         ' + data.overlayId );
        
        error.label = 'Renderer Trigger Error:';
        error.message = data?.error?.message ?? 'Unexpected Error';
        error.payload = data?.error;
        
    } else if ( data?.source ) {
        log.error( data.error );

        error.label = data.source;
        error.message = data?.error?.message ?? data.error ?? 'Unexpected Error';
        error.payload = data?.error;
    
    } else {
        log.error( data );

        error.label = data?.label ?? 'System Error';
        error.message = data?.message ?? data;
        error.payload = data?.payload ?? null;
    }

    mainWindow.webContents.send( 'console:error', error );
}

ipcMain.on( 'app:log:exception', ( event, data ) => {
    appLogException( data );
} );

ipcMain.on( 'app:log:info', ( event, data ) => {
    log.info( data );
} );

// The log watcher window cannot read the Windows region setting, so it asks for it here.
// The {S1.number} short code uses it for digit groups.
ipcMain.on( 'app:get:system-locale', ( event ) => {
    event.sender.send( 'app:get:system-locale', app.getSystemLocale() );
} );

var quitCalled = false;
ipcMain.on( 'app:quit', async ( event, forceQuit ) => {
    if ( forceQuit === true || !logBootstrap.isBackupProcessing ) {
        quitCalled = true;
        winManager.unload();
        await logBootstrap.unload();
        app.quit();
    } else {
        event.sender.send( 'app:quit:failure', {
            code: 'backup'
        } );
    }
} );

process.on( 'exit', () => {
    !quitCalled && app.quit();
} );

ipcMain.on( 'app:minimize', ( event, data ) => {
    mainWindow.minimize();
} );

ipcMain.on( 'app:maximize:toggle', () => {
    if ( mainWindow.isMaximized() ) {
        mainWindow.unmaximize();
    } else {
        mainWindow.maximize();
    }
} );

ipcMain.handle( 'app:maximize:get', () => mainWindow.isMaximized() );

ipcMain.on( 'app:minimize:tray', ( event, data ) => {
    mainWindow.hide();
} );


ipcMain.on( 'app:request:tick', ( event, data ) => {
    sendTick();
} );

ipcMain.on( 'app:get:primary-display', ( event ) => {
    event.sender.send( 'app:get:primary-display', screen.getPrimaryDisplay() );
} );

ipcMain.on( 'app:get:all-display', ( event ) => {
    event.sender.send( 'app:get:all-display', screen.getAllDisplays() );
} );

ipcMain.on( 'combat:record-encounters',
    /**
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {{recordEncounters: boolean}} data The data.
     */
    ( event, data ) => {
        logBootstrap.sendToCombatWatcher( 'combat:record-encounters', data );
    } );

ipcMain.on( 'chat-room:link-received',
    /**
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {{link: string, player: string, server: string}} data The chat link received args.
     */
    ( event, data ) => {
        
        if ( userPreferences.serverTrustedPlayers[ data.server ] && userPreferences.serverTrustedPlayers[ data.server ].includes( data.player ) ) {
            // join server.
            logBootstrap.sendToCombatWatcher( 'chat-room:join-chat-room', data.link );

        } else if ( userPreferences.serverBlockedPlayers[ data.server ] && userPreferences.serverBlockedPlayers[ data.server ].includes( data.player ) ) {
            // ignore
            appLogException( { label: 'Chat Room', message: `Blocked player ${data.player} from server ${data.server}.`, payload: data } );

        } else {
            mainWindow.webContents.send( 'chat-room:link-received', data );
            mainWindow.flashFrame( true );
        }

    } );

ipcMain.on( 'main:console:log', ( event, data ) => { mainWindow.webContents.send( 'console:log', data ); } );

let _tickTimeoutId = -1;
let _tickTriggers = 0;
function sendTick( delay ) {
    delay = delay === true ? true : false;
    let _triggers = triggerDatabase.getAll();
    let _folders = triggerDatabase.getFolders();
    const _charOptions = characterDatabase.getAll().map( f => {
        return {
            characterId: f.characterId,
            name: f.name,
            server: f.server,
            class: f.class,
        };
    } );

    let tickData = {
        characterOptions: _charOptions,
        dkpEntries: dkpDatabase.getAllUnentered(),
        logFile: userPreferences.logFile,
        voiceIndex: userPreferences.voiceIndex,
        masterVolume: userPreferences.masterVolume,
        speechVolume: userPreferences.speechVolume,
        audioVolume: userPreferences.audioVolume,
        baseSpeakingRate: userPreferences.baseSpeakingRate,
        triggers: _triggers,
        triggerChanges: _tickTriggers !== _triggers.length,
        overlays: overlayDatabase.getAll(),
        damageDealtOverlayId: userPreferences.damageDealtOverlayId,
        damageReceivedOverlayId: userPreferences.damageReceivedOverlayId,
        enableFct: userPreferences.enableFct,
        fctShowCriticalsInline: userPreferences.fctShowCriticalsInline,
        hasExtendedDotFocus: userPreferences.hasExtendedDotFocus,
        extendedDotFocusPercent: userPreferences.extendedDotFocusPercent,
        extendedDotFocusDecayLevel: userPreferences.extendedDotFocusDecayLevel,
        isDev: app.isDev(),
        phoneticTransforms: userPreferences.phoneticTransforms,
        ignoredGinaObjects: userPreferences.ignoreGinaObjects,
        folders: _folders,
        fctStyles: userPreferences.fctStyles,
        persistentStorage: userPreferences.persistentStorage,
        enableQuickShareImports: userPreferences.enableQuickShareImports,
        detrimentalOverlayId: userPreferences.detrimentalOverlayId,
        quickShareAuthorsListType: userPreferences.quickShareAuthorsListType,
        quickShareAuthorsList: userPreferences.quickShareAuthorsList,
        characterDisabledTriggers: characterDatabase.getAll().map( c => { return { characterId: c.characterId, disabledTriggers: c.disabledTriggers }; } ),
        triggerProfileDisabledTriggers: characterDatabase.getAllTriggerProfiles().map( tp => { return { triggerProfileId: tp.triggerProfileId, disabledTriggers: tp.disabledTriggers }; } ),
    };

    const _executeTick = () => {
        const perfStart = perf.enabled ? perf.now() : 0;
        _tickTriggers = _triggers?.length ?? 0;
        mainWindow.webContents.send( 'tick', tickData );
        logBootstrap.tick( tickData, characterDatabase );

        if ( winManager.ginaImportWindow != null ) {
            winManager.ginaImportWindow.send( 'tick', tickData );
        }
        perf.enabled && perf.record( 'main: tick', perfStart );
    };
    
    if (_tickTimeoutId > -1) {
        clearTimeout(_tickTimeoutId);
    }

    if ( delay ) {
        _tickTimeoutId = setTimeout( () => {
            _executeTick();
        }, 1000 );

    } else {
        _executeTick();
    }

}

/** @type {import("electron-updater").UpdateInfo} */
var updateInfo = null;

autoUpdater.on( 'update-downloaded', () => {
    log.info( 'update-downloaded executed' );

    if ( !userPreferences.allowPrerelease || Version.compareVersions( updateInfo.version, app.getVersion() ) === 1 ) {

        mainWindow.webContents.send( 'update_downloaded', updateInfo );
        winManager.eachWindow( ( window, identifier ) => {
            log.info( `Sending update to ${identifier}` );
            // TODO: Load update notes markdown.
            window.webContents.send( 'update_downloaded', updateInfo );
        } );

    }

    // Once an update is loaded, stop checking for updates.  Otherwise, every check finds the same
    // newer version and downloads the full installer again.
    doUpdateCheck = false;
    if ( updateCheckTimerId !== undefined ) {
        clearInterval( updateCheckTimerId );
        updateCheckTimerId = undefined;
    }
} );


autoUpdater.on( 'update-available', info => {
    log.info( info );
    updateInfo = info;
    mainWindow.webContents.send( 'update_available', info );
} );

ipcMain.on( 'app:restart', () => {
    log.info( 'app:restart executed' );
    autoUpdater.quitAndInstall();
} );

ipcMain.on( 'app:stop:update-check', () => {
    log.info( 'app:stop:update-check executed' );
    doUpdateCheck = false;
} );

ipcMain.on( 'app:isDev', ( event ) => {
    event.sender.send( 'app:isDev', app.isDev() );
} );

ipcMain.on( 'app:version', ( event ) => {
    log.info( `[app:version] ${app.getVersion()}` );
    event.sender.send( 'app:version', { version: app.getVersion() } );
} );

ipcMain.on( 'clipboard:writeText', ( event, value ) => {
    clipboard.writeText( value );
} );

ipcMain.on( 'quickshare_captured', ( event, quickShareId ) => {
    mainWindow.webContents.send( 'quickshare_captured', quickShareId );
} );

ipcMain.on( 'quicksharePackage_captured', ( event, packageId ) => {
    mainWindow.webContents.send( 'quicksharePackage_captured', packageId );
} );

ipcMain.on( 'main:angular-ready', () => {
    shareFileRendererReady = true;
    sendPendingSharePath();
} );

ipcMain.handle( 'fileshare:save',
    /**
     * Asks the user where to save a .nag file, then writes the share to it.
     *
     * @param {Electron.IpcMainInvokeEvent} event The event args.
     * @param {any} payload The share payload.
     * @param {string} suggestedName The suggested file name.
     */
    async ( event, payload, suggestedName ) => {
        try {
            const baseName = String( suggestedName ?? '' ).replace( /\.nag$/i, '' ).replace( /[<>:"/\\|?*\x00-\x1f]/g, '_' ).trim();
            const result = await dialog.showSaveDialog( BrowserWindow.fromWebContents( event.sender ), {
                title: 'Save trigger share',
                defaultPath: `${baseName || 'Nag triggers'}.nag`,
                filters: [ { name: 'Nag trigger files', extensions: [ 'nag' ] } ],
            } );

            if ( result.canceled || !result.filePath ) {
                return { ok: false, code: 'cancelled' };
            }

            const filePath = path.extname( result.filePath ).toLowerCase() === '.nag' ? result.filePath : `${result.filePath}.nag`;
            const writeResult = ShareFile.writeShareFile( filePath, payload, app.getVersion() );

            if ( !writeResult.ok ) {
                return { ok: false, code: writeResult.code };
            }

            return { ok: true, filePath: filePath };
        } catch ( error ) {
            log.error( '[fileshare:save] Failed to save the share file.', error );
            return { ok: false, code: 'writeFailed', details: error?.message };
        }
    } );

ipcMain.handle( 'fileshare:open',
    /**
     * Asks the user for a share file, then reads and validates it.
     *
     * @param {Electron.IpcMainInvokeEvent} event The event args.
     */
    async ( event ) => {
        try {
            const result = await dialog.showOpenDialog( BrowserWindow.fromWebContents( event.sender ), {
                title: 'Import trigger share',
                properties: [ 'openFile' ],
                filters: [ { name: 'Nag trigger files', extensions: [ 'nag', 'zip', 'json' ] } ],
            } );

            if ( result.canceled || !result.filePaths?.length ) {
                return { ok: false, code: 'cancelled', fileName: '' };
            }

            // Only a share read here is marked as coming from a file, which is what earns it the
            // file size limits when it is cleaned and installed.
            return logShareResult( FileShareOrigin.markFileShares( ShareFile.readShareFile( result.filePaths[ 0 ], app.getVersion() ) ) );
        } catch ( error ) {
            log.error( '[fileshare:open] Failed to open the share file.', error );
            return { ok: false, code: 'damaged', fileName: '', details: 'The file could not be read.' };
        }
    } );

/**
 * Logs a share file read that failed because the zip library is unsupported, and returns
 * the result unchanged.
 *
 * @returns {object} Returns the same result.
 *
 * @param {object} result The share file read result.
 */
function logShareResult( result ) {
    if ( result?.details === 'zip support unavailable' ) {
        log.error( '[fileshare] The zip library does not provide the expected internals. Share files cannot be read.' );
    }
    return result;
}

ipcMain.handle( 'fileshare:read-path',
    /**
     * Reads and validates the share file at the given absolute path.
     *
     * @param {Electron.IpcMainInvokeEvent} event The event args.
     * @param {string} filePath The absolute file path, from a drag and drop.
     */
    async ( event, filePath ) => {
        try {
            if ( typeof filePath !== 'string' || !path.isAbsolute( filePath ) ) {
                return { ok: false, code: 'damaged', fileName: '', details: 'The path is not valid.' };
            }

            return logShareResult( FileShareOrigin.markFileShares( ShareFile.readShareFile( filePath, app.getVersion() ) ) );
        } catch ( error ) {
            log.error( '[fileshare:read-path] Failed to read the share file.', error );
            return { ok: false, code: 'damaged', fileName: '', details: 'The file could not be read.' };
        }
    } );

var pseudoClipboard = {};
ipcMain.on( 'context:store:pseudo-clipboard', ( event, model ) => {
    if ( model && model.key ) {
        pseudoClipboard[ model.key ] = model.value;
    }
} );
ipcMain.on( 'context:get:pseudo-clipboard', ( event, key ) => {
    event.sender.send( `context:get:pseudo-clipboard:${key}`, pseudoClipboard[ key ] );
} );

ipcMain.on( 'window:unfocus', ( event ) => {
    const win = BrowserWindow.fromId( event.sender.id );
    win?.blur();
} );

ipcMain.on( 'death-recap:find-deaths',
    /**
     * 
     * @param {any} event The event args.
     * @param {IpcMessage<string>} message The log file to parse.
     */
    ( event, message ) => {
        winManager.findPlayerDeaths( message.value, message.id );
    }
);

ipcMain.on( 'death-recap:find-deaths:results',
    /**
     * 
     * @param {any} event The event args.
     * @param {IpcMessage<LogFileLocation[]>} message The log file to parse.
     */
     ( event, message ) => {
        mainWindow.webContents.send( `death-recap:find-deaths:${message.id}`, message.value );
    }
);

ipcMain.on( 'main:archive:progress',
    /**
     * Passes the backup progress event to the main window.
     * 
     * @param {any} event Event args.
     * @param {Progress} progress The current backup progress.
     */
    ( event, progress ) => {
        mainWindow.webContents.send( 'archive:progress', progress );
    }
);

// TODO: Update the github pages with a list of available console commands.
ipcMain.on( 'console:command',
    /**
     * Executes the given console command.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string | undefined} command The command to execute.
     */
    async ( event, command ) => {
        let commands = command?.split( ' ' ) ?? [];
        if ( commands.length > 0 ) {
            if ( commands[ 0 ] === 'log' ) {
                if ( commands.length > 1 ) {
                    if ( commands[ 1 ] === 'backup' ) {
                        try {
                            await logBootstrap.backupLogFiles( userPreferences.logMaintenanceRules, userPreferences.logMaintenanceHistory?.length ?? 0 );
                            event.sender.send( 'console:success', { label: 'Backup Event', message: 'Log backup completed successfully.', timestamp: new Date() } );
                        } catch ( error ) {
                            log.error( error );
                            event.sender.send( 'console:error', { label: 'Backup Event', message: 'Log backup failed.', timestamp: new Date(), payload: error } );
                        }
                    }
                }
            } else if ( commands[ 0 ] === 'ping' ) {
                if ( commands.length === 1 ) {
                    event.sender.send( 'console:success', { label: 'Ping', message: 'Ping received.', timestamp: new Date() } );
                } else {
                    event.sender.send( 'console:success', { label: 'Text Ping', message: `Ping received: ${commands.slice( 1 ).join( ' ' )}`, timestamp: new Date() } );
                }
            } else if ( commands[ 0 ] === 'chat' ) {
                if ( commands[ 1 ] === 'create' ) {
                    logBootstrap.sendToCombatWatcher( 'chat-room:start-chat-room', null );
                } else if ( commands[ 1 ] === 'join' ) {
                    logBootstrap.sendToCombatWatcher( 'chat-room:join-chat-room', commands[ 2 ] );
                } else if ( commands[ 1 ] === 'leave' ) {
                    logBootstrap.sendToCombatWatcher( 'chat-room:disconnect', null );
                }
            }
        }
    } );

ipcMain.on( 'chat-room:server-event',
    /**
     * Forwards server events to the main window.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {{type: 'handshake' | 'disconnect', payload: any}} data The message data.
     */
    ( event, data ) => mainWindow.webContents.send( 'chat-room:server-event', data ) );

ipcMain.on( 'chat-room:server-log',
    /**
     * Forwards the chat room log event to the main window.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string} data The chat room id.
     */
    ( event, data ) => mainWindow?.webContents.send( 'chat-room:server-log', data ) );

ipcMain.on( 'chat-room:start-chat-room',
    /**
     * Sends the create chat room event to the combat watcher.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     */
    ( event ) => logBootstrap.sendToCombatWatcher( 'chat-room:start-chat-room', null ) );

ipcMain.on( 'chat-room:join-chat-room',
    /**
     * Sends the create chat room event to the combat watcher.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string} data The chat room link.
     */
    ( event, data ) => logBootstrap.sendToCombatWatcher( 'chat-room:join-chat-room', data ) );

ipcMain.on( 'chat-room:connected',
    /**
     * Forwards the chat room connected event to the main window.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string} data The chat room id.
     */
    ( event, data ) => mainWindow.webContents.send( 'chat-room:connected', data ) );

ipcMain.on( 'chat-room:disconnect',
    /**
     * Disconnects from the chat room.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     */
    ( event ) => logBootstrap.sendToCombatWatcher( 'chat-room:disconnect', null ) );

ipcMain.on( 'chat-room:disconnected',
    /**
     * Sends the chat room disconnected event to the main window.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string} reason The reason for the disconnect.
     */
    ( event, reason ) => mainWindow?.webContents.send( 'chat-room:disconnected', reason ) );

/**
* Sends the console message to the debug console.
* 
* @param {string | {label: string, message: string} | undefined} data The message to send.
*/
const consoleMessage = async ( data ) => {
    if ( typeof data === 'string' ) {
        mainWindow?.webContents.send( 'console:success', { label: 'System Message', message: data, timestamp: new Date() } );
    } else if ( data?.message ) {
        mainWindow?.webContents.send( 'console:success', { label: data.label ?? 'System Message', message: data.message, payload: data.payload, timestamp: new Date() } );
    }
 }

ipcMain.on( 'console:message',
    /**
     * Sends the console message to the debug console.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string | {label: string, message: string} | undefined} data The message to send.
     */
    async ( event, data ) => {
        await consoleMessage( data );
    } );

var memoryCache = {};
ipcMain.on( 'cache:store',
    /**
     * Caches the given value with the given key.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {{key: string, value: any}} data 
     */
    ( event, data ) => {
        memoryCache[ data.key ] = data.value;
    } );

ipcMain.handle( 'get:nag-service-url', ( event, data ) => {
    let nagServiceUri = config.apiEndPoint;
    return nagServiceUri;
} );

ipcMain.on( 'cache:retrieve',
    /**
     * Retrieves the cached item with the given key.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string} key The cache key.
     */
    ( event, key ) => {
        event.sender.send( `cache:retrieve:${key}`, memoryCache[ key ] );
    } );

ipcMain.on( 'cache:clear',
    /**
     * Clears the cached item with the given key.
     * 
     * @param {Electron.IpcMainEvent} event The event args.
     * @param {string} key The cache key.
     */
    ( event, key ) => {
        delete memoryCache[ key ];
    } );

var mainWindowRef = new ForwardRef( () => mainWindow ? mainWindow : null );
var logBootstrapRef = new ForwardRef( () => logBootstrap ? logBootstrap : null );

/**
 * Executes the scheduled backup.
 * 
 * @param {Date} intervalDate The interval date.
 * @param {LogMaintenanceRules} rules The log maintenance rules.
 * @param {string} cronSchedule The log cron schedule.
 */
const executeScheduledLogMaintenance = async ( intervalDate, rules, cronSchedule ) => {
    
    try {
        await logBootstrap.backupLogFiles( rules, userPreferences.logMaintenanceHistory?.length ?? 0 );
        userPreferences.addLogMaintenanceHistory( intervalDate, cronSchedule, true );
        
    } catch ( error ) {
        log.error( error );

    }

}

const scheduler = async () => {
    if ( userPreferences.logMaintenanceRules?.enableLogFileMaintenance === true && userPreferences.logMaintenanceRules?.logSchedule != null && userPreferences.logMaintenanceRules.maintenancePlan === LogMaintenancePlanTypes.BySchedule && !logBootstrap.isBackupProcessing ) {
        const logSchedule = Object.assign( new ScheduledTask(), userPreferences.logMaintenanceRules.logSchedule );
        const lastMaintained = userPreferences.lastMaintenanceCycleDate;
        var interval = cronParser.parseExpression( logSchedule.toCronSchedule() );

        if ( interval.hasPrev() ) {
            var prevInterval = interval.prev().toDate();
            
            if ( lastMaintained == null || lastMaintained.getTime() < prevInterval.getTime() ) {
                // Time to execute a backup!
                executeScheduledLogMaintenance( prevInterval, userPreferences.logMaintenanceRules, logSchedule.toCronSchedule() );
            }
            
        }

    }

    setTimeout( () => {
        scheduler();
    }, 1000 * 60 );
};

app.whenReady().then( () => {

    userPreferences.attachIpcEvents( mainWindowRef, sendTick, logBootstrapRef );
    // The next timed check can be hours away. This listener comes after the one of the preference
    // store, so the check reads the saved value.
    ipcMain.on( 'settings:set', ( event, setting ) => {
        if ( setting.key === 'allowPrerelease' && setting.value === true ) {
            checkForUpdates();
        }
    } );
    winManager.attachIpcEvents( mainWindowRef, overlayDatabase, userPreferences, characterDatabase );
    dkpDatabase.attachIpcEvents( mainWindowRef, sendTick );
    combatDatabase.attachIpcEvents( mainWindowRef, sendTick );
    fileDatabase.attachIpcEvents( mainWindowRef );
    triggerDatabase.attachIpcEvents( mainWindowRef, sendTick, fileDatabase, userPreferences, overlayDatabase );
    overlayDatabase.attachIpcEvents( mainWindowRef, sendTick, triggerDatabase, userPreferences );
    characterDatabase.attachIpcEvents( mainWindowRef, sendTick );
    logBootstrap.boostrapLogWatchers( mainWindowRef, app.isDev(), characterDatabase, sendTick, userPreferences, appLogException, combatDatabase );
    gameResources.attachIpcEvents( mainWindowRef, userPreferences );
    pushRecapStore.attachIpcEvents( mainWindowRef );
    pushScanService.attachIpcEvents( mainWindowRef );
    ginaImporter.initGinaImporter( mainWindowRef, app.isDev() );
    rollTracker.attachIpcEvents( mainWindowRef, userPreferences, ( channel, data ) => winManager.sendToRenderer( channel, data ), phrase => logBootstrap.speakPhrase( phrase ) );

    // TODO: Update this method with the new mouse.js implementation.
    // TODO: There may still be some renderer forwarding that needs to be removed.
    winManager.configureRendererMouseBlockingOnMoveResize( mainWindow ); 

    winManager.loadRenderer();

    triggerDatabase.onTriggerCreated( ( trigger ) => {
        characterDatabase.addToDisabledByDefaultTriggers( trigger.triggerId );
        sendTick( true );
    } );

    triggerDatabase.onTriggerDeleted( ( trigger ) => {
        characterDatabase.removeFromDisabledTriggers( trigger.triggerId );
        sendTick( true );
    } );

    setTimeout( () => {
        scheduler();
    }, 1000 );
} );

/** @type {Electron.WebContents[]} */
const activeWindowSubscribers = [];
/** @type {WinInfo} */
let activeWinInfo = undefined;

ipcMain.on( 'main:active-window:subscribe', ( event ) => {
    if ( !activeWindowSubscribers.includes( event.sender ) ) {
        activeWindowSubscribers.push( event.sender );
        activeWinInfo && event.sender.send( 'active-window:changed', activeWinInfo );
    }
} );

ipcMain.on( 'main:active-window:unsubscribe', ( event ) => {
    if ( activeWindowSubscribers.includes( event.sender ) ) {
        activeWindowSubscribers.splice( activeWindowSubscribers.indexOf( event.sender ), 1 );
    }
} );

/** True once a failure was logged, so a problem that repeats every 100 ms is logged once. */
let hasLoggedActiveWindowFailure = false;

/** True once an overlay visibility failure was logged, for the same reason. */
let hasLoggedOverlayVisibilityFailure = false;

const checkActiveWindow = async () => {
    const perfStart = perf.enabled ? perf.now() : 0;
    let data = undefined;
    try {
        data = await activeWindow();
    } catch ( error ) {
        // The loop must go on, and this tick must not decide anything. With no answer, the
        // overlays keep their state. They do not hide because "no program is in front".
        if ( !hasLoggedActiveWindowFailure ) {
            hasLoggedActiveWindowFailure = true;
            log.error( 'Could not read the active window.', error );
        }
        setTimeout( checkActiveWindow, 100 );
        return;
    }

    if ( nagProcessId == undefined && (data?.owner?.name === 'Electron' || data?.owner?.name === 'EQ Nag') && data?.title === 'Nag' ) {
        nagProcessId = data?.owner?.processId;
    }
    
    if ( activeWinInfo?.id !== data?.id ) {
        activeWinInfo = new WinInfo( data, nagProcessId );

        for ( let i = activeWindowSubscribers.length - 1; i >= 0; i-- ) {
            const webContents = activeWindowSubscribers[ i ];
            if ( !webContents?.isDestroyed() ) {
                webContents.send( 'active-window:changed', activeWinInfo );
            } else {
                activeWindowSubscribers.splice( i, 1 );
            }
        }
    }

    try {
        winManager.updateOverlayVisibility( activeWinInfo );
    } catch ( error ) {
        // A failure here must not stop the active window checks that the DPS meter also relies on.
        if ( !hasLoggedOverlayVisibilityFailure ) {
            hasLoggedOverlayVisibilityFailure = true;
            log.error( 'Could not update the overlay visibility.', error );
        }
    }

    if ( perf.enabled ) {
        perf.record( 'main: active window poll (elapsed)', perfStart );
    }
    setTimeout( checkActiveWindow, 100 );
};

// let x = userPreferences.everquestInstallFolder;

// Pulls the spell name
// document.querySelector('meta[property="og:title"]').getAttribute('content')

// Pulls the duration text
// document.evaluate("//strong[contains(., 'Duration:')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().nextSibling.nextSibling

// spell class, replace NEC with current character's class.
// document.evaluate("//div[contains(@class, 'db-infobox')]/table/tbody/tr/td/strong[contains(., 'NEC')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().textContent

// spell level, used to calculate duration based on current dur ext focus.
// +document.evaluate("//div[contains(@class, 'db-infobox')]/table/tbody/tr/td/strong[contains(., 'NEC')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().parentNode.nextSibling.textContent

// Get landing text
// document.evaluate("//blockquote[contains(., 'Cast on other')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().textContent.split('Cast on other: ')[1].split('Effect Fades: ')[0]

// https://forums.daybreakgames.com/eq/index.php?threads/focus-degradation-math.247916/#post-3642649
// Math.round(48/6*1.15)*6;
// Math.round(baseDuration/6 * (1 + extBonus/100))*6
// things needed: Name, Duration, spell level, current extended affliction amount and decay level
