const { app, BrowserWindow, ipcMain, screen, WebContents } = require( "electron" );
const ForwardRef = require( './forward-ref' );
const OverlayDatabaseStore = require( "./data/overlay-database" );
const UserPreferencesStore = require( "./data/user-preferences" );
const { OverlayWindow, DisplayMetaModel } = require( "./data/models/overlay-window" );
const ArrayUtilities = require( "./utilities/arrays" );
const log = require( 'electron-log' );
const CharacterModel = require( './data/models/character' );
const { IpcMessage } = require( "./data/models/common" );
const { LogFileLocation } = require( "./data/log-file-location" );
const path = require( "path" );
const ElectronUtilities = require( "./utilities/electron" );
const CharacterDatabaseStore = require( "./data/character-database" );
const { RenderTokenModel } = require( "./data/models/renderer" );
const { parseKeepVisibleProgramNames, isProgramKeptVisible, decideOverlayVisibility, overlayHideDelayMs } = require( './utilities/overlay-visibility' );
const perf = require( './utilities/perf' );

/** 
 * We will occassionally need to disable the 'force on top' of the renderer, so 
 * we keep the interval id as a global value.
 * 
 * @type {number} 
 */
let rendererOnTopId = null;

/**
 * Interval that sends the cursor position to the renderer, which uses it to
 * decide whether the overlays should take mouse input.
 *
 * @type {NodeJS.Timeout}
 */
let rendererCursorId = null;
const rendererCursorPollMs = 33;
// Resend an unchanged position this often, so an overlay that appears or
// disappears under a still cursor is still picked up.
const rendererCursorResendMs = 500;

class WindowManager {

    /** @type {BrowserWindow} */
    ginaImportWindow;

    /** @type {BrowserWindow} */
    triggerLibraryWindow;

    /** @type {BrowserWindow} */
    logSimulatorWindow;

    /** @type {BrowserWindow} */
    easyWindow;

    /** @type {Record<string, BrowserWindow>} */
    settingsWindows = {};

    /** @type {BrowserWindow} */
    updateNotesWindow;

    /** @type {ForwardRef<BrowserWindow>} */
    #mainWindow;

    /** @type {BrowserWindow} */
    #renderer;

    /** @type {BrowserWindow} */
    #deathRecap;

    /** @type {BrowserWindow} */
    #pushRecap = null;

    /** @type {{ recap: any, saved: boolean } | null} */
    #pushRecapSnapshot = null;

    /** @type {WebContents} */
    #arrangeCaller;

    /** @type {BrowserWindow[]} */
    #openOverlayEditors = [];

    /** True while the overlay window is hidden because EverQuest is not in front. */
    #areOverlaysHiddenByFocus = false;

    /** @type {number | null} When the program in front stopped keeping the overlays on screen. */
    #notInFrontSinceMs = null;

    /** True while the Arrange Overlays dialog is open, so the overlays stay on screen. */
    #isArrangingOverlays = false;

    /** The list text last turned into matchers, so the list is parsed only when it changes. */
    #parsedProgramNames = null;

    /** @type {string[]} */
    #programMatchers = [];

    #dirname;

    /** @type {UserPreferencesStore} */
    #userPrefDb;

    /** @type {OverlayDatabaseStore} */
    #overlayDatabase;

    /** @type {CharacterDatabaseStore} */
    #characterDatabase;

    /** @type {NodeJS.Timeout} */
    #resumeRendererMouseForwardingTimeout = null;

    /** @type {NodeJS.Timeout} */
    #displayCheckTimeout = null;

    /** @type {number} */
    #windowIndex = 0;

    /** @type {Record<string, Electron.WebContents>} */
    #tokenObservers = {};

    constructor( dirname ) {
        this.#dirname = dirname;
    }










    /**
     * Initialize on ready variables.
     */
    onReady() { }










    /**
     * Attaches store events to ipc main and dispatches react events to the main window.
     * 
     * @param {ForwardRef<BrowserWindow>} mainWindowRef The main window of the application.
     * @param {OverlayDatabaseStore} overlayDatabase The overlay database.
     * @param {UserPreferencesStore} userPreferencesDatabase The user pref database.
     * @param {CharacterDatabaseStore} characterDatabase The character database.
     */
    attachIpcEvents( mainWindowRef, overlayDatabase, userPreferencesDatabase, characterDatabase ) {

        this.#userPrefDb = userPreferencesDatabase;
        this.#mainWindow = mainWindowRef;
        this.#overlayDatabase = overlayDatabase;
        this.#characterDatabase = characterDatabase;

        userPreferencesDatabase.onChanges( () => {
            if ( this.#renderer ) {
                this.#renderer.webContents.send( 'fct:change:fctShowCriticalsInline', userPreferencesDatabase.fctShowCriticalsInline );
            }
        } );

        this.#overlayDatabase.registerNewOverlayHandler( overlay => {
            this.#renderer.webContents.send( 'renderer:overlay:new', overlay );
        } );

        this.#overlayDatabase.registerOverlayUpdateHandler( overlays => {
            this.#renderer.webContents.send( 'renderer:overlay:update', overlays );
        } );

        this.#overlayDatabase.registerCombatGroupUpdateHandler( groups => {
            if ( this.#renderer ) {
                this.#renderer.webContents.send( 'renderer:combatGroups', groups );
            }
        } );

        this.#overlayDatabase.registerOverlayDeleteHandler( overlayId => {
            this.#renderer.webContents.send( 'renderer:overlay:delete', overlayId );
        } );

        ipcMain.on( 'show-settings',
            /**
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {string} name The name of the setting to show.
             */
            ( event, name ) => {
                this.openSettingsWindow( name, mainWindowRef.reference );
            } );

        ipcMain.handle( 'scraper:get:eqsr-spell', async ( event, eqsrUrl ) => {
            return await this.scrapeEqsrResource( eqsrUrl, 'spell' );
        } );

        ipcMain.handle( 'scraper:get:eqsr-itemClick', async ( event, eqsrUrl ) => {
            return await this.scrapeEqsrResource( eqsrUrl, 'clickEffect' );
        } );


        ipcMain.on( 'renderer:token:create',
            /**
             * Sends the given render token to the renderer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {RenderTokenModel} data The token data.
             */
            ( event, data ) => {
                this.#tokenObservers[ data.actionId ] = event.sender;
                this.#renderer.webContents.send( 'renderer:token:create', data );
            } );

        ipcMain.on( 'renderer:execute:list-timer',
            /**
             * Sends the given render token to the renderer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {any} data The list data.
             */
            ( event, data ) => {
                this.#tokenObservers[ data.actionId ] = event.sender;
                this.#renderer.webContents.send( 'renderer:execute:list-timer', data );
            } );

        ipcMain.on( 'renderer:reset:list-timer',
            /**
             * Sends the given render token to the renderer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {any} data The list data.
             */
            ( event, data ) => {
                this.#tokenObservers[ data.actionId ] = event.sender;
                this.#renderer.webContents.send( 'renderer:reset:list-timer', data );
            } );

        ipcMain.on( 'renderer:kill:list-timer',
            /**
             * Sends the given render token to the renderer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {any} data The list data.
             */
            ( event, data ) => {
                this.#tokenObservers[ data.actionId ] = event.sender;
                this.#renderer.webContents.send( 'renderer:kill:list-timer', data );
            } );

        ipcMain.on( 'renderer:token:update',
            /**
             * Sends the given render token to the renderer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {RenderTokenModel} data The token data.
             */
            ( event, data ) => {
                this.#renderer.webContents.send( 'renderer:token:update', data );
            } );
        
        ipcMain.on( 'renderer:token:move',
            /**
             * Forwards the token move event to the observer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {{ actionId: string, bounds: Electron.Rectangle }} data The movement data.
             */
            ( event, data ) => {
                if ( this.#tokenObservers[ data.actionId ] ) {
                    this.#tokenObservers[ data.actionId ].send( 'renderer:token:move', data );
                }
            } );
        
        ipcMain.on( 'renderer:token:destroy',
            /**
             * Forwards the token destroy event to the renderer.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {string} data The action id.
             */
            ( event, data ) => {
                if ( this.#tokenObservers[ data ] ) {
                    // Remove the observer.
                    delete this.#tokenObservers[ data ];
                }
                this.#renderer.webContents.send( 'renderer:token:destroy', data );
            } );

        ipcMain.on( 'trigger:dialog:new', ( event, arg ) => {
            let triggerWindow = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 732,
                height: 870,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            let url = `file://${this.#dirname}/dist/index.html#/trigger/new`;
            if ( arg ) {
                url += `/${arg}`;
            }
            triggerWindow.loadURL( url );
            triggerWindow.once( "ready-to-show", () => {
                triggerWindow.show();
            } );
            triggerWindow.setBackgroundColor( '#1a1a1a' );
            this.configureRendererMouseBlockingOnMoveResize( triggerWindow );
        } );
        
        ipcMain.on( 'trigger:dialog:edit', ( event, arg ) => {
            let triggerWindow = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 732,
                height: 870,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            triggerWindow.loadURL( `file://${this.#dirname}/dist/index.html#/trigger/${arg}` );
            triggerWindow.once( "ready-to-show", () => {
                triggerWindow.show();
            } );
            triggerWindow.setBackgroundColor( '#1a1a1a' );
            this.configureRendererMouseBlockingOnMoveResize( triggerWindow );
        } );

        ipcMain.on( 'trigger:dialog:resize', ( event, size ) => {
            let bwin = BrowserWindow.fromWebContents( event.sender );

            if ( size?.width && size?.height ) {
                bwin.setSize( size.width, size.height );
                bwin.setPosition( ( screen.getPrimaryDisplay().workAreaSize.width / 2 ) - ( size.width / 2 ), ( screen.getPrimaryDisplay().workAreaSize.height / 2 ) - ( size.height / 2 ) );
            } else {
                bwin.setSize( 732, 870 );
                bwin.setPosition( ( screen.getPrimaryDisplay().workAreaSize.width / 2 ) - ( 732 / 2 ), ( screen.getPrimaryDisplay().workAreaSize.height / 2 ) - ( 870 / 2 ) );
            }

        } );
        
        ipcMain.on( 'window:child:close', ( event, arg ) => {
            let bwin = BrowserWindow.fromWebContents( event.sender );
            bwin?.close();
        } );

        ipcMain.on( 'window:primary-display:get',
            /**
             * Answers with the primary display. Windows get only these three values.
             *
             * @param {Electron.IpcMainEvent} event The event args.
             */
            ( event ) => {
                const { bounds, workArea, size } = screen.getPrimaryDisplay();
                event.returnValue = { bounds, workArea, size };
            } );

        ipcMain.on( 'window:cursor:get',
            /**
             * Answers with the position of the cursor at this moment.
             *
             * @param {Electron.IpcMainEvent} event The event args.
             */
            ( event ) => {
                const { x, y } = screen.getCursorScreenPoint();
                event.returnValue = { x, y };
            } );

        ipcMain.on( 'window:click-through:set',
            /**
             * Lets mouse clicks go through the overlay window, or lets the overlay window get them.
             * Only the overlay window can change this.
             *
             * @param {Electron.IpcMainEvent} event The event args.
             * @param {boolean} isClickThrough True to let clicks go through the window.
             */
            ( event, isClickThrough ) => {
                if ( event.sender !== this.#renderer?.webContents ) {
                    return;
                }

                if ( isClickThrough ) {
                    this.#renderer.setIgnoreMouseEvents( true, { forward: false } );
                } else {
                    this.#renderer.setIgnoreMouseEvents( false );
                }
            } );
        
        ipcMain.on( 'window:death-recap',
            /**
             * Loads the death recap for the specified player death.
             * 
             * @param {any} event Event args.
             * @param {IpcMessage<{logFileLoc: LogFileLocation, characterName: string, serverName: string}>} arg The character model.
             */
            ( event, arg ) => {
                this.loadDeathRecap( arg.value.logFileLoc, arg.id, arg.value.characterName, arg.value.serverName );
            }
        );
        
        ipcMain.on( 'window:last-death-recap',
            /**
             * Loads the death recap for the specified player death.
             * 
             * @param {any} event Event args.
             * @param {IpcMessage<{logFilePath: string, characterName: string, serverName: string}>} arg The character model.
             */
            ( event, arg ) => {
                this.loadLastDeathRecap( arg.value.logFilePath, arg.id, arg.value.characterName, arg.value.serverName );
            }
        );

        ipcMain.on( 'window:push-recap',
            /**
             * Loads the push recap for the last boss kill, or for the given fight.
             *
             * @param {any} event Event args.
             * @param {IpcMessage<{logFilePath: string, characterName: string, serverName: string,
             *     recap?: any, saved?: boolean}>} arg The log file, character and fight to show.
             */
            ( event, arg ) => {
                const value = arg?.value ?? {};
                // The recap comes from the renderer, so check its shape.
                // A snapshot is self-contained and needs no log file.
                const hasSnapshot = ( value.recap !== null && value.recap !== undefined )
                    && typeof value.recap === 'object' && typeof value.recap.mob === 'string';
                const hasLogFilePath = typeof value.logFilePath === 'string' && value.logFilePath.length > 0;
                if ( !hasSnapshot && !hasLogFilePath ) {
                    return;
                }

                this.loadPushRecap( hasLogFilePath ? value.logFilePath : '', value.characterName, value.serverName, value.recap, value.saved === true );
            }
        );

        ipcMain.handle( 'push-recap:snapshot', () => this.#pushRecapSnapshot );

        ipcMain.handle( 'push-recaps:hidden:get', () => this.#userPrefDb.hiddenProcTexts );

        ipcMain.on( 'push-recaps:view:set',
            /**
             * Remembers the damage sliders and table sorts of the Push tab.  No window needs
             * telling, because the tab is the only one that shows them.
             *
             * @param {any} event Event args.
             * @param {any} view The view to store, checked before it is kept.
             */
            ( event, view ) => {
                this.#userPrefDb.changePushTabView( view );
            }
        );

        ipcMain.on( 'push-recaps:hidden:set',
            /**
             * Hides or shows a push recap message, and tells the windows that show it.
             *
             * @param {any} event Event args.
             * @param {{ text?: string, hidden?: boolean, clear?: boolean }} arg The change.
             */
            ( event, arg ) => {
                if ( arg?.clear === true ) {
                    arg = { clear: true };
                } else if ( typeof arg?.text !== 'string' || typeof arg?.hidden !== 'boolean' ) {
                    return;
                }
                const hidden = this.#userPrefDb.changeHiddenProcTexts( arg );
                // The Push tab and Settings live in the main window.
                // The overlay window shows no push recap settings.
                const mainWindow = this.#mainWindow.reference;
                if ( mainWindow !== null && mainWindow !== undefined && !mainWindow.isDestroyed() ) {
                    mainWindow.webContents.send( 'settings:changed:pushRecap', this.#userPrefDb.pushRecap );
                }
                if ( this.#pushRecap !== null && this.#pushRecap !== undefined && !this.#pushRecap.isDestroyed() ) {
                    this.#pushRecap.webContents.send( 'push-recap:hidden-changed', hidden );
                }
            }
        );

        ipcMain.on( 'renderer:arrange-overlays', ( event ) => {
            this.#isArrangingOverlays = true;
            this.#renderer.webContents.send( 'renderer:arrange-overlays' );

            if ( rendererOnTopId ) {
                clearInterval( rendererOnTopId );
                rendererOnTopId = null;
            }
        } );

        ipcMain.on( 'renderer:resolution-change-acknowledged', ( event ) => {
            // The user closed the resolution warning, so the current layout is the new normal.
            this.#userPrefDb.rendererBounds = ElectronUtilities.calculateRendererBounds();
        } );

        ipcMain.on( 'renderer:end-arrange-overlays', ( event ) => {
            this.#isArrangingOverlays = false;
            this.#renderer.webContents.send( 'renderer:end-arrange-overlays' );

            if ( rendererOnTopId ) {
                clearInterval( rendererOnTopId );
            }
            rendererOnTopId = setInterval( () => {
                if ( this.#renderer?.isDestroyed() !== false ) {
                    clearInterval( rendererOnTopId );
                    rendererOnTopId = null;
                    return;
                }
                if ( this.#areOverlaysHiddenByFocus ) {
                    // Raising a hidden window could bring it back on screen.
                    return;
                }
                const perfStart = perf.enabled ? perf.now() : 0;
                this.#renderer.setAlwaysOnTop( true, "screen-saver" );
                this.raiseOverlayEditors();
                if ( perf.enabled ) {
                    perf.record( 'window-manager: keep overlays on top', perfStart );
                }
            }, 1000 );
        } );

        ipcMain.on( 'overlay:enable-edit', ( event, overlayId ) => {
            // Note: This is triggered by the NgInit event on the overlay editor window.
            this.#renderer.webContents.send( 'renderer:window:enable-edit', overlayId );
        } );
        
        ipcMain.on( 'overlay:disable-edit', ( event, overlayId ) => {
            this.#renderer.webContents.send( 'renderer:window:disable-edit', overlayId );
        } );

        ipcMain.on( 'overlay:highlight', ( event, overlayId ) => {
            this.#renderer.webContents.send( 'renderer:window:highlight', overlayId );
        } );
        
        ipcMain.on( 'overlay:dim', ( event, overlayId ) => {
            this.#renderer.webContents.send( 'renderer:window:dim', overlayId );
        } );
        
        ipcMain.on( 'overlay:dialog:edit', ( event, overlayId ) => {
            let posData = userPreferencesDatabase.getOverlayEditorPosition( overlayId );
            const editorWidth = 760;
            const hasSavedPosition = posData !== null && posData !== undefined;
            const editorDisplay = hasSavedPosition
                ? screen.getDisplayNearestPoint( { x: posData.x, y: posData.y } )
                : screen.getPrimaryDisplay();
            const editorArea = editorDisplay.workArea;
            const editorHeight = Math.min( 880, editorArea.height );
            let editorX = null;
            let editorY = null;
            if ( hasSavedPosition ) {
                editorX = Math.max( editorArea.x, Math.min( posData.x, editorArea.x + editorArea.width - editorWidth ) );
                editorY = Math.max( editorArea.y, Math.min( posData.y, editorArea.y + editorArea.height - editorHeight ) );
            }
            let overlayEditorDialog = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: editorWidth,
                height: editorHeight,
                frame: false,
                x: editorX,
                y: editorY,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            overlayEditorDialog.setBackgroundColor( '#1a1a1a' );
            overlayEditorDialog.loadURL( `file://${this.#dirname}/dist/index.html#/overlay/${overlayId}` );
            overlayEditorDialog.once( 'dom-read', () => {
                
            } );
            overlayEditorDialog.once( "ready-to-show", () => {
                overlayEditorDialog.show();
                // The overlay renderer sits at the screen-saver level and would cover the editor.
                // Afterwards the renderer's own always-on-top loop raises the editors again.
                overlayEditorDialog.setAlwaysOnTop( true, 'screen-saver' );
                overlayEditorDialog.moveTop();
                overlayEditorDialog.focus();
                this.#openOverlayEditors.push( overlayEditorDialog );
            } );
            overlayEditorDialog.on( 'close', () => {
                let i = this.#openOverlayEditors.indexOf( overlayEditorDialog );
                if ( i > -1 ) {
                    this.#openOverlayEditors.splice( i, 1 );
                }
            } );
            overlayEditorDialog.on( 'move', function () {
                let bounds = overlayEditorDialog.webContents.getOwnerBrowserWindow().getBounds();
                userPreferencesDatabase.setOverlayeEditorPosition( overlayId, bounds.x, bounds.y );
            } );
            this.configureRendererMouseBlockingOnMoveResize( overlayEditorDialog );
        } );
        
        ipcMain.on( 'overlay:dialog:arrange', ( event ) => {
            this.#arrangeCaller = event.sender;

            let overlayMoveDialog = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 520,
                height: 390,
                frame: false,
                resizable: false,
                movable: true,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            overlayMoveDialog.loadURL( `file://${this.#dirname}/dist/index.html#/overlay/arrange` );
            overlayMoveDialog.once( 'dom-read', () => {
                
            } );

            let moveInterval = setInterval( () => {
                if ( overlayMoveDialog.isDestroyed() ) {
                    clearInterval( moveInterval );
                    return;
                }
                overlayMoveDialog.setAlwaysOnTop( true, "screen-saver" );
            }, 500 );

            overlayMoveDialog.on( 'close', () => {
                clearInterval( moveInterval );

                // Alt+F4 closes the dialog without its end message, so the overlays must not stay
                // forced visible.
                this.#isArrangingOverlays = false;
            } );

            overlayMoveDialog.once( "ready-to-show", () => {
                overlayMoveDialog.show();
            } );
            this.configureRendererMouseBlockingOnMoveResize( overlayMoveDialog );

        } );
        
        ipcMain.on( 'overlay:broadcast', ( event, model ) => {
            if ( model?.overlayId ) {
                this.#renderer.webContents.send( 'renderer:overlay:update', [ model ] );
            }
        } );
        
        ipcMain.on( 'overlay:send:component', ( event, component ) => {
            this.#renderer.webContents.send( 'renderer:receive:component', component );
        } );
        
        ipcMain.on( 'renderer:update:component', ( event, e ) => {
            this.#renderer.webContents.send( 'renderer:update:component', e );
        } );
        
        ipcMain.on( 'overlay:send:secondary-action', ( event, token ) => {
            this.#renderer.webContents.send( 'renderer:receive:secondary-action', token );
        } );
        
        ipcMain.on( 'overlay:send:fct-component', ( event, component ) => {
            this.#renderer.webContents.send( 'renderer:receive:fct-component', component );
        } );
        
        ipcMain.on( 'overlay:destroy:component', ( event, instanceId ) => {
            this.#renderer.webContents.send( 'component:destroy', instanceId );
        } );

        ipcMain.on( 'renderer:kill:component', ( event, instanceId ) => {
            this.#renderer.webContents.send( 'renderer:kill:component', instanceId );
        } );
        
        ipcMain.on( 'renderer:stopwatch:stop', ( event, instanceId ) => {
            this.#renderer.webContents.send( 'renderer:stopwatch:stop', instanceId );
        } );
        
        ipcMain.on( 'renderer:reset:overlayDimensions', ( event ) => {
            this.#renderer.webContents.send( 'renderer:reset:overlayDimensions', null );
        } );
        
        ipcMain.on( 'renderer:save:overlayDimensions', ( event ) => {
            this.#renderer.webContents.send( 'renderer:save:overlayDimensions', null );
        } );

        ipcMain.on( 'overlay:arrange:saved', ( event ) => {
            this.#arrangeCaller.send( 'overlay:dialog:arrange-done', true );
        } );

        ipcMain.on( 'overlay:arrange:cancelled', ( event ) => {
            this.#arrangeCaller.send( 'overlay:dialog:arrange-done', false );
        } );

        ipcMain.on( 'overlay:send-to-origin',
            /**
             * Moves the specified overlay to the specified display.
             * 
             * @param {any} event The event arguments.
             * @param {{overlayId: string, displayId: number}} data The display move data.
             */
            ( event, data ) => this.sendOverlayToMiddle( data.overlayId, data.displayId ) );

        ipcMain.on( 'overlay:move-to',
            /**
             * Moves the overlay to a position on a display.
             * 
             * @param {any} event The event arguments.
             * @param {{overlayId: string, displayId: number, x: number, y: number,
             *     width?: number, height?: number}} data The overlay, display and position, and
             *     the size after a resize.
             */
            ( event, data ) => this.moveOverlayTo( data?.overlayId, data?.displayId, data?.x, data?.y, data?.width, data?.height ) );

        ipcMain.on( 'overlay:event:bounds-changed',
            /**
             * Handles the renderer's bounds changed event, converting renderer 
             * coords to display coords and sending the translated coords to 
             * subscribers.
             * 
             * @param {any} event The event args.
             * @param {{overlayId: string, bounds: Electron.Rectangle, displayId: number|null}} d Renderer bounds event data.
             */
            ( event, d ) => {
            
                const display = ElectronUtilities.determineContainingDisplay( d.bounds );

                if ( display == undefined ) {
                    // If a display could not be found, then send to the middle of the primary display.
                    const primaryDisplay = screen.getPrimaryDisplay();
                    this.sendOverlayToMiddle( d.overlayId, primaryDisplay.id );

                } else {
                
                    d.displayId = display.id;
                    
                    d.displayBounds = display.bounds;
                    d.bounds.x = d.bounds.x - display.bounds.x;
                    d.bounds.y = d.bounds.y - display.bounds.y;
    
                    this.#mainWindow.reference.webContents.send( 'overlay:event:bounds-changed', d );
                    this.#openOverlayEditors.forEach( window => {
                        window?.webContents.send( 'overlay:event:bounds-changed', d );
                    } );
                    
                }
            } );

        ipcMain.on( 'overlay:event:bounds-moving',
            /**
             * Forwards the box position while it is dragged to the open overlay editors, so
             * their position boxes follow along. Nothing is saved; the main window is not told.
             *
             * @param {any} event The event args.
             * @param {{overlayId: string, bounds: Electron.Rectangle}} movingData Bounds data.
             */
            ( event, movingData ) => {
                const openEditors = this.#openOverlayEditors.filter( window => window && !window.isDestroyed() );
                if ( openEditors.length === 0 ) {
                    return;
                }

                const movingBounds = movingData?.bounds;
                const hasFiniteBounds = [ movingBounds?.x, movingBounds?.y, movingBounds?.width, movingBounds?.height ]
                    .every( value => Number.isFinite( value ) );
                if ( !hasFiniteBounds ) {
                    return;
                }

                const display = ElectronUtilities.determineContainingDisplay( movingBounds );
                if ( display === undefined || display === null ) {
                    return;
                }

                const payload = {
                    overlayId: movingData.overlayId,
                    bounds: {
                        x: movingBounds.x - display.bounds.x,
                        y: movingBounds.y - display.bounds.y,
                        width: movingBounds.width,
                        height: movingBounds.height,
                    },
                    displayId: display.id,
                    displayBounds: display.bounds,
                };
                openEditors.forEach( window => window.webContents.send( 'overlay:event:bounds-moving', payload ) );
            } );

        ipcMain.on( 'gina:dialog:import', ( event, arg ) => {
            this.ginaImportWindow = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 1000,
                height: 800,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            let url = `file://${this.#dirname}/dist/index.html#/gina/import`;
            if ( arg ) {
                url += `/${arg}`;
            }
            this.ginaImportWindow.loadURL( url );
            this.ginaImportWindow.once( "ready-to-show", () => {
                this.ginaImportWindow.show();
                event.sender.send( 'gina:dialog:import', true );
            } );
            this.ginaImportWindow.on( 'closed', () => {
                this.ginaImportWindow = null;
            } );
            this.ginaImportWindow.setBackgroundColor( '#1a1a1a' );
            this.configureRendererMouseBlockingOnMoveResize( this.ginaImportWindow );

            // Open the DevTools.
            if ( app.isDev() ) {
                this.ginaImportWindow.webContents.openDevTools( { mode: 'undocked' } );
            }
            
        } );

        ipcMain.on( 'trigger:dialog:library', ( event, arg ) => {
            this.triggerLibraryWindow = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 1200,
                height: 800,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            if ( app.isDev() ) {
                this.triggerLibraryWindow.webContents.openDevTools( { mode: 'undocked' } );
            }
            let url = `file://${this.#dirname}/dist/index.html#/trigger/library`;
            if ( arg ) {
                url += `/${arg}`;
            }
            this.triggerLibraryWindow.loadURL( url );
            this.triggerLibraryWindow.once( "ready-to-show", () => {
                this.triggerLibraryWindow.show();
                event.sender.send( 'trigger:dialog:library', true );
            } );
            this.triggerLibraryWindow.on( 'closed', () => {
                this.triggerLibraryWindow = null;
            } );
            this.triggerLibraryWindow.setBackgroundColor( '#1a1a1a' );
            this.configureRendererMouseBlockingOnMoveResize( this.triggerLibraryWindow );
        } );

        ipcMain.on( 'trigger:dialog:log-simulator', ( event, arg ) => {
            this.logSimulatorWindow = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 1000,
                height: 800,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            if ( app.isDev() ) {
                this.logSimulatorWindow.webContents.openDevTools( { mode: 'undocked' } );
            }
            
            let url = `file://${this.#dirname}/dist/index.html#/log/simulator`;
            if ( arg ) {
                url += `/${arg}`;
            }
            this.logSimulatorWindow.loadURL( url );
            this.logSimulatorWindow.once( "ready-to-show", () => {
                this.logSimulatorWindow.show();
                event.sender.send( 'trigger:dialog:log-simulator', true );
            } );
            this.logSimulatorWindow.on( 'closed', () => {
                this.logSimulatorWindow = null;
            } );
            this.logSimulatorWindow.setBackgroundColor( '#1a1a1a' );
            this.configureRendererMouseBlockingOnMoveResize( this.logSimulatorWindow );

        } );

        ipcMain.on( 'trigger:dialog:easy-window', ( event, arg ) => {
            
            if ( this.easyWindow != null ) {
                return;
            }

            this.easyWindow = new BrowserWindow( {
                parent: mainWindowRef.reference,
                modal: false,
                show: false,
                width: 1000,
                height: 800,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/main.js' ),
                }
            } );

            if ( app.isDev() ) {
                this.easyWindow.webContents.openDevTools( { mode: 'undocked' } );
            }
            
            let url = `file://${this.#dirname}/dist/index.html#/easy`;
            if ( arg ) {
                url += `/${arg}`;
            }
            this.easyWindow.loadURL( url );
            this.easyWindow.once( "ready-to-show", () => {
                this.easyWindow.show();
                event.sender.send( 'trigger:dialog:easy-window', true );
            } );
            this.easyWindow.on( 'closed', () => {
                this.easyWindow = null;
            } );
            this.easyWindow.setBackgroundColor( '#1a1a1a' );
            this.configureRendererMouseBlockingOnMoveResize( this.easyWindow );

        } );

        ipcMain.on( 'window:update-notes:show', ( event, arg ) => {
            this.showUpdateNotes(event, arg);
        } );

        ipcMain.on( 'renderer:clear-all', ( event, arg ) => {
            if ( !this.#renderer?.isDestroyed() ) {
                this.#renderer?.webContents.send( 'renderer:clear-all', null );
            }
        } );
        
        ipcMain.on( 'renderer:get-displays-meta', ( event ) => {
            if ( !this.#renderer?.isDestroyed() ) {
                this.#renderer?.webContents.send( 'renderer:get-displays-meta', this.getDisplaysMeta() );
            }
        } );
        
        ipcMain.on( 'renderer:current-encounter', ( event, encounter ) => {
            if ( !this.#renderer?.isDestroyed() ) {
                this.#renderer?.webContents.send( 'renderer:current-encounter', encounter );
            }
        } );
        
        ipcMain.on( 'renderer:encounter-reset', ( event, encounterDps ) => {
            if ( !this.#renderer?.isDestroyed() ) {
                this.#renderer?.webContents.send( 'renderer:encounter-reset', encounterDps );
            }
        } );
        
        userPreferencesDatabase.onFctStyleChanges.push( fctStyles => {
            if ( !this.#renderer?.isDestroyed() ) {
                this.#renderer?.webContents.send( 'fctStyles', fctStyles );
            }
        } );
    }









    
    /**
     * Shows the update notes window.
     * 
     * @param {any} event The ipc message event object.
     * @param {any} arg Passed as a query string to the url.
     */
    showUpdateNotes( event, arg ) {
        this.updateNotesWindow = new BrowserWindow( {
            parent: this.#mainWindow.reference,
            modal: false,
            show: false,
            width: 1000,
            height: 800,
            frame: false,
            webPreferences: {
                nodeIntegration: false,
                devTools: app.isDev(),
                preload: path.join( __dirname, '/preloaders/main.js' ),
                contextIsolation: true,
                sandbox: false,
            }
        } );

        if ( app.isDev() ) {
            this.updateNotesWindow.webContents.openDevTools( { mode: 'undocked' } );
        }
        let url = `file://${this.#dirname}/dist/index.html#/update-notes`;
        if ( arg ) {
            url += `/${arg}`;
        }
        this.updateNotesWindow.loadURL( url );
        this.updateNotesWindow.once( "ready-to-show", () => {
            this.updateNotesWindow.show();
            event && event.sender.send( 'window:update-notes:show', true );
        } );
        this.updateNotesWindow.on( 'closed', () => {
            this.updateNotesWindow = null;
        } );
        this.updateNotesWindow.setBackgroundColor( '#1a1a1a' );
        this.configureRendererMouseBlockingOnMoveResize( this.updateNotesWindow );
        this.centerBrowserWindowOn( this.updateNotesWindow, this.#mainWindow.reference );
    }










    /**
     * Centers the given centerBWin on top of the given refBWin.
     * 
     * @param {BrowserWindow} centerBWin The browser window to center.
     * @param {BrowserWindow} refBWin The browser window to be centered on.
     */
    centerBrowserWindowOn( centerBWin, refBWin ) {
        let mainWinBounds = refBWin.getBounds();
        let middleX = mainWinBounds.x + ( mainWinBounds.width / 2 );
        let middleY = mainWinBounds.y + ( mainWinBounds.height / 2 );

        let winBounds = centerBWin.getBounds();
        winBounds.x = Math.round( middleX - ( winBounds.width / 2 ) );
        winBounds.y = Math.round( middleY - ( winBounds.height / 2 ) );
        
        centerBWin.setBounds( winBounds );
    }
    









    /**
     * Loads the unified renderer window.
     */
    loadRenderer() {

        let bounds = this.#userPrefDb.rendererBounds;
        let calcBounds = ElectronUtilities.calculateRendererBounds();
        let executeRendererBoundsChange = false;
        // A new profile has no saved bounds yet; that isn't a resolution change.
        const hadSavedBounds = !ElectronUtilities.invalidScreenBounds( bounds );

        // If the current size of the renderer doesn't match the calculated size, then we need to resize/move our overlays.
        if ( ElectronUtilities.invalidScreenBounds( bounds ) || !ElectronUtilities.compareRectangles( bounds, calcBounds, true ) ) {
            this.#userPrefDb.rendererBounds = calcBounds;
            // If the renderer bounds have diverged enough from the calculated bounds, then we need to execute the renderer bounds change.
            executeRendererBoundsChange = true;
            bounds = calcBounds;
        }

        log.info( '[Renderer:loadRenderer] Loading renderer bounds', bounds );

        let renderer = new BrowserWindow( {
            transparent: true,
            frame: false,
            resizable: false,
            movable: false,
            webPreferences: {
                nodeIntegration: false,
                devTools: app.isDev(),
                preload: path.join( __dirname, '/preloaders/renderer.js' ),
                contextIsolation: true,
                sandbox: false,
                // The overlay timers must keep running while the window is hidden.
                backgroundThrottling: false,
            },
            skipTaskbar: true,
            maximizable: false,
            enableLargerThanScreen: true,
        } );

        // TODO: Put the padding in the size calculations and not here.
        // Reducing the height by 1 pixel will allow access to a hidden taskbar.
        renderer.setBounds( {
            width: bounds.width,
            height: bounds.height - 1,
            x: bounds.x,
            y: bounds.y,
        } );
        
        renderer.loadURL( `file://${__dirname}/threads/renderer.html?originX=${0 - bounds.x}&originY=${0 - bounds.y}&glowOnStart=${this.#userPrefDb.glowOnStartup === true ? 'true' : 'false'}` );
        // renderer.loadURL( `file://${__dirname}/threads/renderer.html` );
        renderer.setIgnoreMouseEvents( true, { forward: false } );

        // https://github.com/electron/electron/issues/10078#issuecomment-331581160
        renderer.setAlwaysOnTop( true, "screen-saver" );
        renderer.setVisibleOnAllWorkspaces( true );
        renderer.setFullScreenable( false );
        
        // renderer.setAlwaysOnTop( true, "screen-saver" );
        
        // Open the DevTools.
        if ( app.isDev() ) {
            renderer.webContents.openDevTools( { mode: 'undocked' } );
        }

        renderer.webContents.once( 'dom-ready', () => {
            renderer.webContents.send( 'fct:change:fctShowCriticalsInline', this.#userPrefDb.fctShowCriticalsInline );
            renderer.webContents.send( 'renderer:combatGroups', this.#overlayDatabase.getCombatGroups() );

            if ( executeRendererBoundsChange ) {
                let overlays = this.mutateOverlays( this.#overlayDatabase.getAll() );
                let newOrigin = { x: 0 - bounds.x, y: 0 - bounds.y };

                // Send the mutated overlays to the renderer.
                this.#renderer.webContents.send( 'renderer:resolution-changed', { overlays: overlays, origin: newOrigin } );

                if ( hadSavedBounds && this.#userPrefDb.enableCheckWindowPosition ) {
                    // Send a warning to the main window that the resolution has changed.
                    this.#mainWindow.reference.webContents.send( 'dialog:warning', { code: 'Renderer:ResolutionChanged' } );
                }
            }
        } );

        this.#renderer = renderer;

        rendererOnTopId = setInterval( () => {
            if ( this.#renderer?.isDestroyed() !== false ) {
                clearInterval( rendererOnTopId );
                rendererOnTopId = null;
                return;
            }
            if ( this.#areOverlaysHiddenByFocus ) {
                // Raising a hidden window could bring it back on screen.
                return;
            }
            const perfStart = perf.enabled ? perf.now() : 0;
            this.#renderer.setAlwaysOnTop( true, "screen-saver" );
            this.#renderer.setVisibleOnAllWorkspaces( true );
            this.#renderer.setFullScreenable( false );
            this.raiseOverlayEditors();
            if ( perf.enabled ) {
                perf.record( 'window-manager: keep overlays on top', perfStart );
            }
        }, 1000 );

        renderer.once( 'closed', () => {
            if ( rendererOnTopId ) {
                clearInterval( rendererOnTopId );
                rendererOnTopId = null;
            }
        } );

        // Reading the cursor here is cheap; the renderer used to ask for it
        // 30 times a second through @electron/remote, which cost CPU in both
        // processes even with nothing on screen.
        let lastCursor = null;
        let lastCursorSent = 0;
        // The cursor poll runs about 30 times a second, so only 1 call in 10 is timed (scaled up).
        let perfCursorPolls = 0;
        // False while the overlay window has nothing that the player can click.
        let isCursorNeeded = true;
        const pollCursor = () => {
            if ( this.#renderer?.isDestroyed() !== false ) {
                return;
            }
            const perfStart = perf.enabled && ++perfCursorPolls % 10 === 0 ? perf.now() : 0;
            const cursor = screen.getCursorScreenPoint();
            const now = Date.now();
            // The slow poll sends each time. A timer that fires early must not skip a send.
            if ( !isCursorNeeded || cursor.x !== lastCursor?.x || cursor.y !== lastCursor?.y
                || now - lastCursorSent >= rendererCursorResendMs ) {
                lastCursor = cursor;
                lastCursorSent = now;
                this.#renderer.webContents.send( 'renderer:cursor', cursor );
            }
            if ( perfStart > 0 ) {
                perf.record( 'window-manager: cursor poll', perfStart, 10 );
            }
        };










        /**
         * Starts the cursor poll again at the speed that the overlay window needs.
         *
         * @param {boolean} isNeeded True while the overlay window has something to click.
         */
        const setCursorPollSpeed = ( isNeeded ) => {
            clearInterval( rendererCursorId );
            isCursorNeeded = isNeeded;
            rendererCursorId = setInterval( pollCursor, isNeeded ? rendererCursorPollMs : rendererCursorResendMs );
            if ( isNeeded ) {
                // The overlay window has an old position, so send the current one now.
                lastCursor = null;
                pollCursor();
            }
        };
        setCursorPollSpeed( true );

        // This listener hears only the overlay window. A new page knows nothing yet, so it
        // starts at full speed.
        renderer.webContents.ipc.on( 'renderer:cursor:needed', ( event, isNeeded ) => setCursorPollSpeed( isNeeded ) );
        renderer.webContents.on( 'did-start-loading', () => setCursorPollSpeed( true ) );

        ipcMain.once( 'main:angular-ready', () => {
            if ( this.#userPrefDb.enableCheckWindowPosition ) {
                log.info( '[WindowManager:main:angular-ready] Initiating overlay position checks.' );
                this.checkOverlayPositions( true );
            }
        } );

    }










    /**
     * Loads a death recap for the specified character.
     * 
     * @param {string} logFilePath The character to view the death recap.
     */
    findPlayerDeaths( logFilePath, messageId ) {

        let deathRecap = new BrowserWindow( {
            transparent: true,
            frame: false,
            resizable: true,
            movable: true,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                devTools: app.isDev(),
                sandbox: false,
                preload: path.join( __dirname, '/preloaders/death-recap.js' ),
            },
            skipTaskbar: true,
            maximizable: false,
        } );

        let size = { width: 1100, height: 800 };
        let workAreaSize = screen.getPrimaryDisplay().workAreaSize;

        deathRecap.setBounds( {
            width: size.width,
            height: size.height,
            x: ( workAreaSize.width - size.width ) / 2,
            y: ( workAreaSize.height - size.height ) / 2,
        } );
        
        deathRecap.loadURL( `file://${__dirname}/windows/death-recap.html?logFilePath=${encodeURI( logFilePath )}&lineNo=&messageId=${encodeURI(messageId)}` );
        deathRecap.setIgnoreMouseEvents( true );
        
        // Open the DevTools.
        if ( app.isDev() ) {
            deathRecap.webContents.openDevTools( { mode: 'undocked' } );
        }
        
    }

    openSettingsWindow( name, mainWindow ) {
        
        if ( this.settingsWindows[ name ] != null ) {
            
            if ( this.settingsWindows[ name ].isMinimized() ) {
                this.settingsWindows[ name ].restore();
            }

            this.settingsWindows[ name ].setAlwaysOnTop( true );
            this.settingsWindows[ name ].focus();
            this.settingsWindows[ name ].setAlwaysOnTop( false );
                
            return;
        }

        let windowSize = { width: 1000, height: 800 };

        if ( name === 'combatStatistics' ) {
            windowSize = { width: 1150, height: 1000 };
        }

        let settingsWindow = new BrowserWindow( {
            modal: false,
            show: false,
            width: windowSize.width,
            height: windowSize.height,
            frame: false,
            skipTaskbar: false,
            maximizable: true,
            minimizable: true,
            resizable: true,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                devTools: app.isDev(),
                sandbox: false,
                preload: path.join( __dirname, '/preloaders/main.js' ),
            }
        } );

        this.settingsWindows[ name ] = settingsWindow;

        if ( app.isDev() ) {
            settingsWindow.webContents.openDevTools( { mode: 'undocked' } );
        }
        
        let url = `file://${this.#dirname}/dist/index.html#/settings/${name}`;

        settingsWindow.loadURL( url );
        settingsWindow.once( "ready-to-show", () => {
            settingsWindow.show();
        } );
        settingsWindow.on( 'closed', () => {
            this.settingsWindows[ name ] = null;
        } );
        settingsWindow.setBackgroundColor( '#1a1a1a' );
        this.configureRendererMouseBlockingOnMoveResize( settingsWindow );

    }










    /**
     * Loads the last death recap screen.
     * 
     * @param {string} logFilePath The full path to the log file.
     * @param {string} messageId The message id.
     * @param {string} characterName The name of the character that died.
     * @param {string} serverName The name of the server.
     */
    loadLastDeathRecap( logFilePath, messageId, characterName, serverName ) {
        this._loadDeathRecap( logFilePath, 'last', messageId, characterName, serverName );
    }










    /**
     * Loads a death recap for the specified character.
     * 
     * @param {LogFileLocation} logFileLocation The location in the log file where death happened.
     * @param {string} messageId The ipc message id.
     * @param {string} characterName The name of the character.
     * @param {string} serverName The name of the server.
     */
    loadDeathRecap( logFileLocation, messageId, characterName, serverName ) {
        this._loadDeathRecap( logFileLocation.logFilePath, logFileLocation.lineNo, messageId, characterName, serverName );
    }










    /**
     * Loads the death recap screen.
     * 
     * @param {string} logFilePath The full path to the log file.
     * @param {number|'last'} lineNo The line number of the death, or 'last' to pull the latest death.
     * @param {string} messageId The message id.
     * @param {string} characterName The name of the character that died.
     * @param {string} serverName The name of the server.
     */
    _loadDeathRecap( logFilePath, lineNo, messageId, characterName, serverName ) {
        
        let deathRecap = new BrowserWindow( {
            transparent: true,
            frame: false,
            resizable: true,
            movable: true,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                devTools: app.isDev(),
                sandbox: false,
                preload: path.join( __dirname, '/preloaders/death-recap.js' ),
            },
            skipTaskbar: false,
            maximizable: true,
            minimizable: true,
        } );

        let size = { width: 1100, height: 800 };
        let workAreaSize = screen.getPrimaryDisplay().workAreaSize;

        deathRecap.setBounds( {
            width: size.width,
            height: size.height,
            x: ( workAreaSize.width - size.width ) / 2,
            y: ( workAreaSize.height - size.height ) / 2,
        } );

        let characterModel = this.#characterDatabase.findCharacterByNameAndServer( characterName, serverName );
        
        deathRecap.loadURL( `file://${__dirname}/windows/death-recap.html?logFilePath=${encodeURI( logFilePath )}&lineNo=${lineNo}&characterName=${encodeURI( characterName )}&messageId=${encodeURI( messageId )}&takp=${characterModel?.takp ? '1' : '0'}&thj=${characterModel?.thj ? '1' : '0'}` );
        deathRecap.setAlwaysOnTop( true, "screen-saver" );
        
        // Open the DevTools.
        if ( app.isDev() ) {
            deathRecap.webContents.openDevTools( { mode: 'undocked' } );
        }

        deathRecap.webContents.once( 'dom-ready', () => {
            deathRecap.setAlwaysOnTop( false, "screen-saver" );
        } );

        // TODO: Remove this code or come back and try again.  Cannot get auto-
        //       close to work because settin focus doesn't actually set focus, 
        //       even though Electron reports that focus is set.
        
        // let checkFocus = () => {
        //     let focused = deathRecap.isFocused();
        //     // console.log( 'derp', focused );

        //     if ( focused )
        //         setTimeout( () => checkFocus(), 100 );
        //     else {
        //         deathRecap?.close();
        //         deathRecap = null;
        //     }
        // };
        

        // let c = 0;
        // let limit = 10;
        // let setFocus = () => {
        //     c++;
        //     deathRecap.webContents.focus();
        //     deathRecap.focus();

        //     console.log( 'deathRecap.isFocused()', deathRecap.isFocused() );

        //     if ( deathRecap.isFocused() ) {
        //         deathRecap.minimize();
                
        //         deathRecap.on( 'blur', () => {
        //             console.log( 'window blur called' );
        //         } );
        //         deathRecap.webContents.on( 'blur', () => {
        //             console.log( 'webContents blur called' );
        //         } );

        //         setTimeout( () => {
        //             deathRecap.restore();
        //             deathRecap.focus();
        //             deathRecap.show();
        //             console.log( 'resetting focus' );
        //             setTimeout( () => checkFocus(), 100 );
        //         }, 1000 );
        //     }
        //     else if ( c < limit )
        //         setTimeout( () => setFocus(), 100 );
        // };

        // deathRecap.on( 'show', () => {
        //     setTimeout( () => setFocus(), 100 );
            
        //     // deathRecap.on( 'blur', () => {
        //     //     console.log( 'blur called' );
        //     //     deathRecap?.close();
        //     //     deathRecap = null;
        //     // } );
        // } );

        // deathRecap.on( 'blur', () => this.#mainWindow.reference.webContents.send('console:log', 'shown') );
        // deathRecap.on( 'always-on-top-changed', () => console.log( 'always-on-top-changed' ) );

        this.#deathRecap = deathRecap;
        this.configureRendererMouseBlockingOnMoveResize( this.#deathRecap );
    }










    /**
     * Loads the push recap window, reusing it when it is already open.
     *
     * @param {string} logFilePath The full path to the log file.
     * @param {string} characterName The name of the character.
     * @param {string} serverName The name of the server.
     * @param {any} [recap] The saved summary of the fight to show, instead of the last kill.
     * @param {boolean} [saved] True when the given fight is already in the saved recaps.
     */
    loadPushRecap( logFilePath, characterName, serverName, recap, saved ) {

        let pushRecap = this.#pushRecap;
        const recapPrefs = this.#userPrefDb.pushRecap;
        const snapshot = ( recap !== null && recap !== undefined ) && typeof recap === 'object' && typeof recap.mob === 'string';
        this.#pushRecapSnapshot = snapshot ? { recap: recap, saved: saved === true } : null;
        const query = `snapshot=${snapshot}&logFilePath=${encodeURIComponent( logFilePath )}&characterName=${encodeURIComponent( characterName )}&eqFolder=${encodeURIComponent( this.#userPrefDb.everquestInstallFolder ?? '' )}&userData=${encodeURIComponent( app.getPath( 'userData' ) )}&quietGap=${encodeURIComponent( recapPrefs?.quietGapSeconds ?? 30 )}&saveRecaps=${recapPrefs?.saveRecaps !== false}`;

        if ( pushRecap !== null && pushRecap !== undefined && !pushRecap.isDestroyed() ) {
            if ( pushRecap.isMinimized() ) {
                pushRecap.restore();
            }
            pushRecap.loadURL( `file://${__dirname}/windows/push-recap.html?${query}` );
            pushRecap.focus();
            return;
        }

        pushRecap = new BrowserWindow( {
            transparent: true,
            frame: false,
            resizable: true,
            movable: true,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                devTools: app.isDev(),
                sandbox: false,
                preload: path.join( __dirname, '/preloaders/push-recap.js' ),
            },
            skipTaskbar: false,
            maximizable: true,
            minimizable: true,
        } );

        const size = { width: 1000, height: 720 };
        const workAreaSize = screen.getPrimaryDisplay().workAreaSize;

        pushRecap.setBounds( {
            width: size.width,
            height: size.height,
            x: Math.round( ( workAreaSize.width - size.width ) / 2 ),
            y: Math.round( ( workAreaSize.height - size.height ) / 2 ),
        } );

        pushRecap.loadURL( `file://${__dirname}/windows/push-recap.html?${query}` );

        pushRecap.on( 'closed', () => {
            if ( this.#pushRecap === pushRecap ) {
                this.#pushRecap = null;
                this.#pushRecapSnapshot = null;
            }
        } );

        this.#pushRecap = pushRecap;
        this.configureRendererMouseBlockingOnMoveResize( pushRecap );
    }










    /**
     * Closes the death recap window.
     */
    closeDeathRecap() {
        this.#deathRecap?.close();
        this.#deathRecap = null;
    }










    /**
     * Returns a list of all displays meta information.
     * 
     * @returns {DisplayMetaModel[]} Returns an array of display meta data.
     */
    getDisplaysMeta() {
        let displays = screen.getAllDisplays();
        let primaryDisplay = screen.getPrimaryDisplay();

        let output = displays.map( display => {
            let output = new DisplayMetaModel();

            output.id = display.id;
            output.bounds = display.bounds;
            output.label = display.label;
            output.isPrimary = display.id === primaryDisplay.id;

            return output;
        } );

        return output;
    }










    /**
     * Unloads all windows.
     */
    unload() {
        if ( rendererOnTopId ) {
            clearInterval( rendererOnTopId );
            rendererOnTopId = null;
        }
        if ( rendererCursorId ) {
            clearInterval( rendererCursorId );
            rendererCursorId = null;
        }
        if ( !this.#renderer?.isDestroyed() ) {
            this.#renderer?.close();
        }
        if ( this.settingsWindows ) {
            Object.keys( this.settingsWindows ).forEach( key => {
                if ( !this.settingsWindows[ key ]?.isDestroyed() ) {
                    this.settingsWindows[ key ]?.close();
                }
            } );
        }
        this.#renderer = null;
    }









    
    /**
     * Iterates each active window and executes function.
     * 
     * @param {( window: BrowserWindow, identifier: string ) => void} fn Iteratee
     */
    /**
     * Sends the given message to the overlay renderer.
     *
     * @param {string} channel The ipc channel.
     * @param {any} data The message data.
     */
    sendToRenderer( channel, data ) {
        if ( this.#renderer && !this.#renderer.isDestroyed() ) {
            this.#renderer.webContents.send( channel, data );
        }
    }










    eachWindow( fn ) {

        if ( this.ginaImportWindow ) {
            fn( this.ginaImportWindow, 'ginaImportWindow' );
        }

        if ( this.triggerLibraryWindow ) {
            fn( this.triggerLibraryWindow, 'triggerLibraryWindow' );
        }

        if ( this.logSimulatorWindow ) {
            fn( this.logSimulatorWindow, 'logSimulatorWindow' );
        }

        if ( this.updateNotesWindow ) {
            fn( this.updateNotesWindow, 'updateNotesWindow' );
        }

        if ( this.#renderer ) {
            fn( this.#renderer, 'rendererWindow' );
        }

    }










    /**
     * Checks all window positions and moves then back if the window isn't in 
     * edit  mode.
     * 
     * @description 
     *      NOTES:
     *      We won't save changes to the overlay positions here.  If changes 
     *      are made, those changes are sent to the renderer.  If show warning 
     *      is true, then we will display the warning and allow the user to use 
     *      the arrainge window to tweak/save changes to the overlays.
     */
    checkOverlayPositions( showWarning ) {
        showWarning = showWarning === true;
        var currentSize = this.#renderer.getBounds();
        let newSize = ElectronUtilities.calculateRendererBounds();
        let overlays = this.#overlayDatabase.getAll();

        // The saved bounds are the last layout the user accepted. Returning to
        // it (e.g. monitors turned back on after sleep) isn't a resolution
        // change, so the saved bounds are only replaced when the user
        // acknowledges the warning.
        const normalSize = this.#userPrefDb.rendererBounds;
        const backToNormal = !ElectronUtilities.invalidScreenBounds( normalSize ) && ElectronUtilities.compareRectangles( normalSize, newSize, true );

        // If the current size of the renderer doesn't match the calculated size, then we need to resize/move our overlays.
        if ( !ElectronUtilities.compareRectangles( currentSize, newSize, false ) ) {

            // Because the size includes the relative position to the primary
            // display, we can find the (x0,y0) point of the primary display using
            // this simple formula.
            let newOrigin = { x: 0 - newSize.x, y: 0 - newSize.y };

            if ( this.#resizeRenderer( newSize ) ) {
                overlays = this.mutateOverlays( overlays );
                this.#renderer.webContents.send( 'renderer:resolution-changed', { overlays: overlays, origin: newOrigin } );

                if ( backToNormal ) {
                    // Close the warning if it's still open.
                    this.#mainWindow.reference.webContents.send( 'dialog:warning:resolved', { code: 'Renderer:ResolutionChanged' } );
                } else if ( showWarning ) {
                    this.#mainWindow.reference.webContents.send( 'dialog:warning', { code: 'Renderer:ResolutionChanged' } );
                }
            }
        }
    }










    /**
     * Checks overlay positions once the display layout has settled. Monitors
     * turning off or on fire a burst of display events, so wait until there
     * have been none for a few seconds.
     */
    scheduleOverlayPositionCheck() {
        clearTimeout( this.#displayCheckTimeout );
        this.#displayCheckTimeout = setTimeout( () => this.checkOverlayPositions( true ), 3000 );
    }










    /**
     * Mutates the overlays to the new display.
     * 
     * @returns {OverlayWindow[]} Returns the overlays that were moved.
     * 
     * @param {OverlayWindow[]} overlays The overlays to be moved.
     */
    mutateOverlays( overlays ) {
        const displays = screen.getAllDisplays();
        
        overlays.forEach( overlay => {
            const display = displays.find( f => f.id === overlay.displayId );

            if ( display && overlay.displayBounds ) {
                let boundsChanged = !ElectronUtilities.compareRectangles( overlay.displayBounds, display.bounds, true );

                // First, let's see if the OS has just swapped the display id's around.
                if ( boundsChanged ) {
                    const matchingDisplay = displays.find( f => ElectronUtilities.compareRectangles( overlay.displayBounds, f.bounds, true ) );
                    if ( matchingDisplay != null ) {
                        overlay.displayId = matchingDisplay.id;
                        overlay.displayBounds = matchingDisplay.bounds;
                        overlay.displayLabel = matchingDisplay.label;

                        boundsChanged = false;
                        
                    }
                }

                // If the bounds have changed, and we couldn't find a matching display, then let's attempt to fix the issue.
                if ( boundsChanged ) {
                    let hRatio = display.bounds.width / overlay.displayBounds.width;
                    let vRatio = display.bounds.height / overlay.displayBounds.height;
                    
                    overlay.x = overlay.x * hRatio;
                    overlay.width = overlay.width * hRatio;
                    overlay.y = overlay.y * vRatio;
                    overlay.height = overlay.height * vRatio;
                    overlay.displayBounds = display.bounds;
                    
                }
            } else {
                // If the display no longer exists, then do nothing and the renderer will render it offscreen based on the previous relative display position to origin.
            }

        } );

        return overlays;
    }










    /**
     * Resizes the renderer window.
     * 
     * @returns {boolean} Returns true if the resize was successful.
     * 
     * @param {Electron.Rectangle} newSize The new size for the renderer.
     */
    #resizeRenderer( newSize ) {

        let original = this.#renderer?.getBounds();

        // setSize and setPosition will not work if the window is not movable and resizable.
        this.#renderer.movable = true;
        this.#renderer.resizable = true;

        // Reducing the height by 1 pixel will allow access to a hidden taskbar.
        this.#renderer?.setSize( newSize.width, newSize.height - 1 );
        this.#renderer?.setPosition( newSize.x, newSize.y );

        // Lock this window back down.
        this.#renderer.movable = false;
        this.#renderer.resizable = false;

        let resized = this.#renderer?.getBounds();

        // We only want to return true if the window was actually moved/resized,
        // not if the setSize/setPosition calls didn't cause an exception.
        return ( original?.x !== resized?.x && newSize?.x === resized?.x ) ||
            ( original?.y !== resized?.y && newSize?.y === resized?.y ) ||
            ( original?.width !== resized?.width && newSize?.width === resized?.width ) ||
            ( original?.height !== resized?.height && newSize?.height === resized?.height );
    }










    /**
     * Moves the specified overlay to a position on a display, keeping it on that display. When a
     * size is given, the overlay is resized too, and stays inside the display.
     * 
     * @param {string} overlayId The id of the desired overlay.
     * @param {number} displayId The id of the desired display.
     * @param {number} x The new left edge, relative to the display.
     * @param {number} y The new top edge, relative to the display.
     * @param {number} [width] The new width, or undefined to keep the current one.
     * @param {number} [height] The new height, or undefined to keep the current one.
     */
    moveOverlayTo( overlayId, displayId, x, y, width, height ) {
        const display = screen.getAllDisplays().find( f => f.id === displayId );
        const overlay = typeof overlayId === 'string' ? this.#overlayDatabase.find( overlayId ) : null;
        const displayMissing = display === null || display === undefined;
        const overlayMissing = overlay === null || overlay === undefined;
        if ( displayMissing || overlayMissing || !Number.isFinite( x ) || !Number.isFinite( y ) ) {
            return;
        }

        const hasNewWidth = Number.isFinite( width ) && width > 0;
        const hasNewHeight = Number.isFinite( height ) && height > 0;
        if ( hasNewWidth ) {
            overlay.windowWidth = Math.round( Math.min( width, display.size.width ) );
        }
        if ( hasNewHeight ) {
            overlay.windowHeight = Math.round( Math.min( height, display.size.height ) );
        }
        // An overlay saved without a size is drawn at the default size on the map, so clamp
        // with it too.
        const overlayWidth = overlay.windowWidth > 0 ? overlay.windowWidth : 500;
        const overlayHeight = overlay.windowHeight > 0 ? overlay.windowHeight : 400;
        const maxX = Math.max( 0, display.size.width - overlayWidth );
        const maxY = Math.max( 0, display.size.height - overlayHeight );
        overlay.x = Math.round( Math.min( Math.max( 0, x ), maxX ) );
        overlay.y = Math.round( Math.min( Math.max( 0, y ), maxY ) );
        overlay.displayId = displayId;
        overlay.displayBounds = display.bounds;

        try {
            this.#overlayDatabase.update( overlay );
        } catch ( error ) {
            log.error( `[Overlay:moveOverlayTo] Could not save overlay ${overlayId}: ${error?.message ?? error}` );
            return;
        }

        // The main window and open editors keep their own copy of the overlay, so they need the
        // new position or the editor's Save would write the old one back.
        this.notifyOverlayBoundsChanged( overlay, display );

        // The renderer is gone while Nag is closing; the saved position still applies next start.
        if ( this.#renderer === null || this.#renderer === undefined || this.#renderer.isDestroyed() ) {
            return;
        }

        // The move message only carries a position, while the update message redraws the overlay
        // with its new size.
        if ( hasNewWidth || hasNewHeight ) {
            this.#renderer.webContents.send( 'renderer:overlay:update', [ overlay ] );
            return;
        }

        this.#renderer.webContents.send( 'renderer:overlay:move', { overlayId: overlayId, x: overlay.x, y: overlay.y, displayBounds: display.bounds } );
    }










    /**
     * Tells the main window and the open overlay editors where an overlay now sits, in the same
     * form as a bounds change coming from the renderer.
     * 
     * @param {any} overlay The overlay that moved.
     * @param {Electron.Display} display The display the overlay is on.
     */
    notifyOverlayBoundsChanged( overlay, display ) {
        const payload = {
            overlayId: overlay.overlayId,
            bounds: { x: overlay.x, y: overlay.y, width: overlay.windowWidth, height: overlay.windowHeight },
            displayId: display.id,
            displayBounds: display.bounds,
            // Main already saved this position, unlike a drag of the overlay window itself, so an
            // editor's Cancel must not put the old one back.
            persisted: true,
        };
        const mainWindow = this.#mainWindow?.reference;
        if ( mainWindow !== null && mainWindow !== undefined && !mainWindow.isDestroyed() ) {
            mainWindow.webContents.send( 'overlay:event:bounds-changed', payload );
        }
        this.#openOverlayEditors.forEach( window => {
            if ( !window.isDestroyed() ) {
                window.webContents.send( 'overlay:event:bounds-changed', payload );
            }
        } );
    }










    /**
     * Hides the overlay window while EverQuest is not in front and shows it again when EverQuest,
     * Nag or an overlay editor is in front. Runs on each active window check, so the work with
     * the setting off is one property read.
     *
     * @param {WinInfo | undefined} activeWindowInfo The program in front, from the active window
     *      check in main.js (its owner name, owner path and process id).
     */
    updateOverlayVisibility( activeWindowInfo ) {
        const isFeatureEnabled = this.#userPrefDb.hideOverlaysWhenUnfocused;
        if ( !isFeatureEnabled && !this.#areOverlaysHiddenByFocus ) {
            return;
        }
        // unload() sets the renderer to null, and the checks keep running until the app exits.
        if ( !this.#renderer || this.#renderer.isDestroyed() ) {
            return;
        }

        const programNames = this.#userPrefDb.keepOverlaysVisibleProgramNames;
        if ( programNames !== this.#parsedProgramNames ) {
            this.#parsedProgramNames = programNames;
            this.#programMatchers = parseKeepVisibleProgramNames( programNames ).matchers;
        }

        // Every window of Nag belongs to the one main process, so this covers all of them.
        const isNagInFront = activeWindowInfo?.processId === process.pid;
        const ownerPath = activeWindowInfo?.ownerPath ?? '';
        const fileName = ownerPath.substring( Math.max( ownerPath.lastIndexOf( '\\' ), ownerPath.lastIndexOf( '/' ) ) + 1 );
        const isInFront = isNagInFront || isProgramKeptVisible( this.#programMatchers, [ activeWindowInfo?.ownerName, fileName ] );

        const previousState = { isHidden: this.#areOverlaysHiddenByFocus, notInFrontSinceMs: this.#notInFrontSinceMs };
        const openEditorCount = this.#openOverlayEditors.filter( editor => !editor.isDestroyed() ).length;
        const nextState = decideOverlayVisibility( previousState, {
            isFeatureEnabled: isFeatureEnabled,
            isInFront: isInFront,
            isForcedVisible: this.#isArrangingOverlays || openEditorCount > 0,
            nowMs: Date.now(),
            hideDelayMs: overlayHideDelayMs,
        } );

        this.#notInFrontSinceMs = nextState.notInFrontSinceMs;
        if ( nextState.isHidden === previousState.isHidden ) {
            return;
        }
        this.#areOverlaysHiddenByFocus = nextState.isHidden;
        if ( nextState.isHidden ) {
            this.#renderer.hide();
        } else {
            // showInactive keeps the focus on the program in front.
            this.#renderer.showInactive();
        }
    }










    /**
     * Raises the open overlay editors above the overlay renderer, the focused one last so it
     * stays on top. Runs from the renderer's own always-on-top loop, so the two never alternate.
     */
    raiseOverlayEditors() {
        const editors = this.#openOverlayEditors.filter( editor => !editor.isDestroyed() );
        const focusedEditor = editors.find( editor => editor.isFocused() );
        const ordered = editors.filter( editor => editor !== focusedEditor );
        if ( focusedEditor !== undefined ) {
            ordered.push( focusedEditor );
        }
        ordered.forEach( editor => editor.setAlwaysOnTop( true, 'screen-saver' ) );
    }










    /**
     * Sends the specified overlay to the middle of the main monitor.
     * 
     * @param {string} overlayId The id of the desired overlay.
     * @param {number} displayId The id of the desired display.
     */
    sendOverlayToMiddle( overlayId, displayId ) {
        const display = screen.getAllDisplays().find( f => f.id === displayId );
        if ( display != null ) {
            let overlay = this.#overlayDatabase.find( overlayId );
            
            log.info( `[Overlay:sendOverlayToMiddle] Sending overlay ${overlayId} to middle of display ${displayId}` );
            
            overlay.x = ( display.size.width - overlay.windowWidth ) / 2;
            overlay.y = ( display.size.height - overlay.windowHeight ) / 2;
            overlay.displayId = displayId;
            overlay.displayBounds = display.bounds;
    
            this.#overlayDatabase.update( overlay );
    
            this.notifyOverlayBoundsChanged( overlay, display );
            this.#renderer.webContents.send( 'renderer:overlay:move', { overlayId: overlayId, x: overlay.x, y: overlay.y, displayBounds: display.bounds } );
        }
    }










    /**
     * Attaches event handlers to the given browser window that disables the 
     * mouse forwarding for the renderer while the browser window is being 
     * resized/moved.
     * 
     * @param {BrowserWindow} win The browser window to configure.
     */
    configureRendererMouseBlockingOnMoveResize( win ) {
        
        win.on( 'will-move', e => {

            // If a timeout for resuming mouse forwarding is active, let's cancel it.
            if ( this.#resumeRendererMouseForwardingTimeout != null ) {
                clearTimeout( this.#resumeRendererMouseForwardingTimeout );
                this.#resumeRendererMouseForwardingTimeout = null;
            }

            // Tell renderer to stop capturing mouse capture forwarding.
            this.pauseRendererMouseForwarding();

            // Start a new timeout that will reactivate the mouse forwarding.
            this.#resumeRendererMouseForwardingTimeout = setTimeout( () => {
                this.resumeRendererMouseForwarding();
            }, 500 );
            
        } );

        win.on( 'will-resize', e => {

            // If a timeout for resuming mouse forwarding is active, let's cancel it.
            if ( this.#resumeRendererMouseForwardingTimeout != null ) {
                clearTimeout( this.#resumeRendererMouseForwardingTimeout );
                this.#resumeRendererMouseForwardingTimeout = null;
            }

            // Tell renderer to stop capturing mouse capture forwarding.
            this.pauseRendererMouseForwarding();

            // Start a new timeout that will reactivate the mouse forwarding.
            this.#resumeRendererMouseForwardingTimeout = setTimeout( () => {
                this.resumeRendererMouseForwarding();
            }, 500 );
        } );
        

    }










    /**
     * Pauses mouse forwarding for the renderer.
     */
    pauseRendererMouseForwarding() {
        this.#renderer.webContents.send( 'renderer:mouse-forwarding:pause', {} );
        this.#renderer.setIgnoreMouseEvents( true, { forward: false } );
    }










    /**
     * Resumes mouse forwarding for the renderer.
     */
    resumeRendererMouseForwarding() {
        this.#renderer?.webContents.send( 'renderer:mouse-forwarding:resume', {} );
        this.#renderer?.setIgnoreMouseEvents( true, { forward: true } );
    }


    /**
     * Opens a thread that parses the given url for the EQResource Spell.
     * 
     * @returns {Promise<string>} Returns the scraped spell.
     * 
     * @param {string} url The EQResource Spell url.
     * @param {'spell'|'clickEffect'|undefined} scrapeAction The type of scrape action to execute.
     */
    scrapeEqsrResource( url, scrapeAction ) {
        
        scrapeAction = scrapeAction ? scrapeAction : 'spell';
        let wi = ++this.#windowIndex;

        /** @type {Promise<string>} */
        let p = new Promise( ( resolve, reject ) => {
            
            let scraperWindow = new BrowserWindow( {
                parent: this.#mainWindow.reference,
                modal: false,
                show: false,
                width: 732,
                height: 870,
                frame: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    devTools: app.isDev(),
                    sandbox: false,
                    preload: path.join( __dirname, '/preloaders/scraper-eqsr.js' ),
                }
            } );
        
            // Open the DevTools.
            if ( app.isDev() ) {
                scraperWindow.webContents.openDevTools( { mode: 'undocked' } );
            }

            const doneChannel = 'scraper:done[' + wi + ']';
            const errorChannel = 'scraper:error[' + wi + ']';
            let isSettled = false;
            let timeoutHandle = null;

            /**
             * Answers the caller exactly once, whichever of the five endings comes first (page
             * result, page error, load failure, timeout, window closed), and cleans up.
             *
             * @param {Error|null} failure The reason the scrape failed, or null when it worked.
             * @param {any} scrapedResult The scraped data when the scrape worked.
             */
            const settle = ( failure, scrapedResult ) => {
                if ( isSettled ) {
                    return;
                }
                isSettled = true;

                if ( failure ) {
                    log.error( `[Scraper:EQSR] ${failure.message}` );
                }

                clearTimeout( timeoutHandle );
                ipcMain.removeAllListeners( doneChannel );
                ipcMain.removeAllListeners( errorChannel );

                if ( scraperWindow && !scraperWindow.isDestroyed() ) {
                    scraperWindow.close();
                }
                scraperWindow = null;

                if ( failure ) {
                    reject( failure );
                } else {
                    resolve( scrapedResult );
                }
            };

            ipcMain.once( doneChannel, ( event, spell ) => {
                settle( null, spell );
            } );

            ipcMain.once( errorChannel, ( event, error ) => {
                settle( error instanceof Error ? error : new Error( String( error ) ), null );
            } );

            // A page that never answers (site down, no connection) would otherwise leave the caller
            // waiting forever. A normal scrape takes a few seconds, so 30 seconds allows for a slow
            // connection without leaving a dialog stuck.
            timeoutHandle = setTimeout( () => {
                settle( new Error( 'The spell or item page took too long to answer.' ), null );
            }, 30000 );

            scraperWindow.webContents.on( 'did-fail-load',
                ( event, errorCode, errorDescription, validatedUrl, isMainFrame ) => {
                    // Code -3 is a navigation that was replaced by another one, not a failure.
                    if ( isMainFrame && errorCode !== -3 ) {
                        settle( new Error( `The spell or item page could not be loaded (${errorDescription}).` ), null );
                    }
                } );

            scraperWindow.on( 'closed', () => {
                settle( new Error( 'The spell or item window was closed before it finished.' ), null );
            } );

            scraperWindow.loadURL( `file://${__dirname}/threads/scraper-eqsr.html?i=${wi}&action=${scrapeAction}&url=${encodeURI( JSON.stringify( url ) )}` );

        } );
    
        return p;
    }
    









}

module.exports = WindowManager;
