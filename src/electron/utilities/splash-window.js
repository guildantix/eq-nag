const { app, BrowserWindow, screen } = require( 'electron' );
const log = require( 'electron-log' );
const path = require( 'path' );

/** The splash window while it is showing, otherwise null. */
let splashWindow = null;

/** Safety timer that closes the splash if the main window never reports it is ready. */
let splashSafetyTimer = null;

/** Shortest time the splash stays up once shown, because users asked to be able to see it. */
const minimumSplashDisplayMilliseconds = 4000;

/** When the splash was shown, in epoch milliseconds, or null while it is not on screen. */
let splashShownAt = null;

/** Timer for a close that waits for the minimum display time, or null when none is waiting. */
let splashDelayedCloseTimer = null;

/** Callback to run once a waiting splash closes (it shows the main window), or null. */
let pendingAfterSplashClosed = null;

/** Longest time the splash may stay up, so a failed start can never leave it pinned on screen. */
const maximumSplashVisibleMilliseconds = 60 * 1000;










/**
 * Whether the splash window is currently showing.
 *
 * @returns {boolean} True when a splash window exists and has not been destroyed.
 */
function isSplashWindowOpen() {
    return splashWindow !== null && !splashWindow.isDestroyed();
}










/**
 * Shows the startup splash so the user can see Nag is starting while big logs load. The page is
 * static and script-free, and the window gets no preload and no Node access, so it cannot be
 * used to reach Nag's internals.
 */
function showSplashWindow() {
    if ( isSplashWindowOpen() ) {
        return;
    }

    // The main window may open on another monitor than the primary one, so the splash goes where
    // the user is looking: the display under the mouse cursor.
    const splashWidth = 520;
    const splashHeight = 340;
    const cursorDisplayWorkArea = screen.getDisplayNearestPoint( screen.getCursorScreenPoint() ).workArea;

    splashWindow = new BrowserWindow( {
        width: splashWidth,
        height: splashHeight,
        x: cursorDisplayWorkArea.x + Math.round( ( cursorDisplayWorkArea.width - splashWidth ) / 2 ),
        y: cursorDisplayWorkArea.y + Math.round( ( cursorDisplayWorkArea.height - splashHeight ) / 2 ),
        frame: false,
        transparent: true,
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: false,
        show: false,
        title: 'EQ Nag',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            devTools: app.isDev(),
        },
    } );

    // Show only once painted, so the user never sees an empty frame.
    splashWindow.once( 'ready-to-show', () => {
        if ( isSplashWindowOpen() ) {
            // Inactive, so the splash never takes keyboard focus from the game. An inactive window
            // can open behind the window in front, so it is raised on top while it opens and then
            // released, which lets other windows cover it afterwards instead of pinning it over
            // the game.
            splashWindow.setAlwaysOnTop( true );
            splashWindow.showInactive();
            splashWindow.moveTop();
            splashWindow.setAlwaysOnTop( false );
            splashShownAt = Date.now();
            log.info( '[splash:show] Splash window shown.' );
        }
    } );

    splashWindow.on( 'closed', () => {
        splashWindow = null;
    } );

    splashWindow.webContents.once( 'did-finish-load', () => {
        if ( isSplashWindowOpen() ) {
            // The page has no scripts (its CSP forbids them), so the version is set from here.
            splashWindow.webContents.executeJavaScript(
                `document.getElementById( 'version' ).textContent = ${JSON.stringify( `EQ Nag v${app.getVersion()}` )};`
            ).catch( () => { } );
        }
    } );

    // The path contains "electron", which keeps it out of the file protocol interceptor's rewrite.
    const loadingSplashWindow = splashWindow;
    loadingSplashWindow.loadFile( path.join( app.getAppPath(), 'src', 'electron', 'splash', 'splash.html' ) ).catch( ( error ) => {
        // A splash closed on purpose rejects its load too; a newer splash must not be closed by it.
        if ( loadingSplashWindow !== splashWindow ) {
            return;
        }

        log.warn( '[splash:show] Splash page failed to load.', error );
        closeSplashWindowAndRunPendingCallback();
    } );

    splashSafetyTimer = setTimeout( () => {
        log.warn( '[splash:safety-timeout] Closing the splash after the safety timeout.' );
        closeSplashWindowAndRunPendingCallback();
    }, maximumSplashVisibleMilliseconds );
}










/**
 * Closes the splash once it has been on screen for the minimum display time, then calls the
 * callback, so a fast start does not flash the splash away before anyone can read it and the main
 * window never appears on top of it. When the splash is not open the callback runs right away. The
 * splash's own safety timeout and a failed splash page run the callback early, so the main window
 * is never left hidden. Closing the splash through closeSplashWindow() cancels the callback,
 * because callers do that when the main window is gone or Nag is quitting.
 *
 * @param {function(): void} onClosed Called once the splash is closed, or at once if none is open.
 */
function closeSplashWindowWhenShownLongEnough( onClosed ) {
    if ( !isSplashWindowOpen() ) {
        onClosed();
        return;
    }

    // A splash whose page is still loading has not been shown yet, so it gets the full time.
    const remainingMilliseconds = splashShownAt === null
        ? minimumSplashDisplayMilliseconds
        : minimumSplashDisplayMilliseconds - ( Date.now() - splashShownAt );

    if ( remainingMilliseconds <= 0 ) {
        closeSplashWindow();
        onClosed();
        return;
    }

    if ( splashDelayedCloseTimer !== null ) {
        clearTimeout( splashDelayedCloseTimer );
    }

    pendingAfterSplashClosed = onClosed;
    splashDelayedCloseTimer = setTimeout( () => {
        splashDelayedCloseTimer = null;
        closeSplashWindowAndRunPendingCallback();
    }, remainingMilliseconds );
}










/**
 * Closes the splash and then runs the callback waiting for it, if any. Used by the splash's own
 * close routes (minimum time reached, safety timeout, failed splash page) and by main window load
 * failures or crashes, which must still let the main window appear instead of leaving it hidden.
 */
function closeSplashWindowAndRunPendingCallback() {
    const afterSplashClosed = pendingAfterSplashClosed;
    closeSplashWindow();

    if ( afterSplashClosed !== null ) {
        afterSplashClosed();
    }
}










/**
 * Closes the splash window, if it is showing, and clears its safety timer.
 */
function closeSplashWindow() {
    if ( splashSafetyTimer !== null ) {
        clearTimeout( splashSafetyTimer );
        splashSafetyTimer = null;
    }

    if ( splashDelayedCloseTimer !== null ) {
        clearTimeout( splashDelayedCloseTimer );
        splashDelayedCloseTimer = null;
    }

    pendingAfterSplashClosed = null;

    splashShownAt = null;

    if ( isSplashWindowOpen() ) {
        log.info( '[splash:close] Splash window closed.' );
        splashWindow.destroy();
    }

    splashWindow = null;
}










module.exports = {
    showSplashWindow,
    closeSplashWindow,
    closeSplashWindowAndRunPendingCallback,
    closeSplashWindowWhenShownLongEnough,
};
