const { app, BrowserWindow, ipcMain, screen } = require( "electron" );
const Store = require( './store' );
const _ = require( 'lodash' );
const {
    Trigger,
    TriggerFolder,
    TriggerAction,
    ActionTypes,
    Tag,
    ImportTypes,
    TimerRestartBehaviors,
    TriggerPackageMetaModel,
    TriggerPackageVersion,
    PackageFolder,
    PackageTrigger,
    PackageFileModel,
    QuickShareVersion,
    QuickShareModel,
    QuickShareMetaModel,
    TriggerStoreModel,
    DuplicateTriggerAction,
    OwnedTriggerAction,
    TriggerConditionTypes,
    TriggerParseHistoryModel,
    legacyPushRecapActionType,
    pushRecapFeatureKey,
} = require( './models/trigger' );
const ForwardRef = require( '../forward-ref' );
const { sanitizeTriggerIcons } = require( '../utilities/icons' );
const { removeDuplicatePackageFolders } = require( './package-folders' );
const customAlphabet = require( 'nanoid' ).customAlphabet;
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const idLen = 16;
const nanoid = customAlphabet( alphabet, 16 );
const ArrayUtilities = require( '../utilities/arrays' );
const { normalizeSharedModel, normalizeSharedOverlayInput, serverShareLimits } = require( '../utilities/share-trigger-fields' );
const { getShareLimits } = require( '../utilities/file-share-origin' );
const { buildReportConsoleLines, buildReportLogLines, maxLoggedItemLines, readReport } = require( '../utilities/share-report' );
const log = require( 'electron-log' );
const StringUtilities = require( "../utilities/string" );
const Fuse = require( 'fuse.js' );
const eqZones = require( './models/everquest-zones' );
const FilesDatabaseStore = require( "./files-database" );
const UserPreferencesStore = require( "./user-preferences" );
const { migrateTriggerData } = require( "./migrations/trigger-database-migrations" );
/** @type {Trigger} */
const clearAllTrigger = require( "./predefined-triggers/clear-all.json" );
/** @type {Trigger} */
const captureZoneTrigger = require( "./predefined-triggers/capture-zone.json" );
/** @type {Trigger} */
const displaySpellBeingCastTrigger = require( "./predefined-triggers/display-spell-being-cast.json" );
/** @type {Trigger} */
const captureCastingTrigger = require( "./predefined-triggers/capture-casting.json" );
/** @type {Trigger} */
const pushRecapTrigger = require( './predefined-triggers/push-recap.json' );

/** @type {FilesDatabaseStore} */
var _fileStore;
/** @type {UserPreferencesStore} */
var _userPreferences;
/** @type {{ find: ( overlayId: string ) => object }} */
let _overlayDatabase;

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_tags = {
    // isCaseSensitive: false,
    includeScore: true,
    // shouldSort: true,
    // includeMatches: false,
    // findAllMatches: false,
    // minMatchCharLength: 1,
    // location: 0,
    // threshold: 0.6,
    // distance: 100,
    // useExtendedSearch: false,
    // ignoreLocation: false,
    // ignoreFieldNorm: false,
    keys: [
        { name: 'name', weight: 1.0 },
        { name: 'actions.displayText', weight: 1.0 },
        { name: 'actions.endingSoonText', weight: 1.0 },
        { name: 'actions.endingSoonSpeakPhrase', weight: 1.0 },
        { name: 'actions.endingClipboardText', weight: 1.0 },
        { name: 'actions.endedText', weight: 1.0 },
        { name: 'actions.endedClipboardText', weight: 1.0 },
        { name: 'actions.endedSpeakPhrase', weight: 1.0 },
        { name: 'comments', weight: 0.9 },
        { name: 'allakhazamUrl', weight: 0.9 },
        { name: 'capturePhrases.phrase', weight: 0.9 },
        // We provide low weights on the id fields to enforce an exact match.
        { name: 'triggerId', weight: 0.01 },
        { name: 'folderId', weight: 0.01 },
    ]
};

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_names = {
    includeScore: true,
    keys: [
        { name: 'name', weight: 1.0 },
    ]
};

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_comments = {
    includeScore: true,
    keys: [
        { name: 'comments', weight: 1.0 },
    ]
};

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_phrases = {
    includeScore: true,
    keys: [
        { name: 'capturePhrases.phrase', weight: 1.0 },
    ]
};

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_speak = {
    includeScore: true,
    keys: [
        { name: 'actions.endingSoonSpeakPhrase', weight: 1.0 },
        { name: 'actions.endedSpeakPhrase', weight: 1.0 },
    ]
};

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_displayText = {
    includeScore: true,
    keys: [
        { name: 'actions.displayText', weight: 1.0 },
        { name: 'actions.endingSoonText', weight: 1.0 },
        { name: 'actions.endedText', weight: 1.0 },
    ]
};

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_clipboard = {
    includeScore: true,
    keys: [
        { name: 'actions.endingClipboardText', weight: 1.0 },
        { name: 'actions.endedClipboardText', weight: 1.0 },
    ]
};

/** @type {TriggerParseHistoryModel[]} */
let successfulTriggerExecutions = [];
/** @type {TriggerParseHistoryModel[]} */
let failedTriggerExecutions = [];
/** @type {TriggerParseHistoryModel[]} */
let exceptionHistory = [];
/** @type {Electron.WebContents[]} */
const installedIdSubscribers = [];

/** @type {((trigger: Trigger) => void)[]} */
var onCreatedHandlers = [];
/** @type {((trigger: Trigger) => void)[]} */
var onRemovedHandlers = [];

class TriggerDatabaseStore extends Store {

    /** 
     * The data store for this object.
     * @type {TriggerStoreModel}
     * */
    #data;

    /**
     * If true, orphaned triggers were found and moved to the orphan folder.
     * @type {boolean}
     */
    #orphanedFound = false;

    get count() {
        return this.#data?.triggers?.length;
    }

    constructor() {
        super( {
            configName: "trigger-database",
            defaults: { triggers: [], folders: [], tags: [], installedPackages: [] },
        } );
        
        this.#data = this.parseDataFile();
        this.findOrphanedTriggers();
        this.processPredefinedTriggers();

        app.whenReady().then( () => {
            migrateTriggerData( this.#data, this.configName, data => {
                this.#data = data;
                this.storeDataFile( this.#data );
            } );
        } );
    }










    /**
     * Executes the given function, passing in the new trigger, when a new trigger is added.
     * 
     * @param {(trigger: Trigger) => void} fn The callback function.
     */
    onTriggerCreated( fn ) {
        let i = onCreatedHandlers.indexOf( fn );
        if ( i < 0 ) {
            onCreatedHandlers.push( fn );
        } else {
            onCreatedHandlers[ i ] = fn;
        }
    }










    /**
     * Executes the given function, passing in the deleted trigger, when a trigger is deleted.
     * 
     * @param {(trigger: Trigger) => void} fn The callback function.
     */
    onTriggerDeleted( fn ) {
        let i = onRemovedHandlers.indexOf( fn );
        if ( i < 0 ) {
            onRemovedHandlers.push( fn );
        } else {
            onRemovedHandlers[ i ] = fn;
        }
    }










    /**
     * Loads predefined triggers and replaces any changes made by the user with the predfined value.
     */
    processPredefinedTriggers() {

        let castingIndex = ArrayUtilities.findIndex( this.#data?.triggers, f => f.triggerId === captureCastingTrigger.triggerId );
        if ( castingIndex > -1 ) {
            this.#data.triggers[ castingIndex ] = captureCastingTrigger;
        } else {
            this.#data.triggers.push( captureCastingTrigger );
            this.storeDataFile( this.#data );
        }

        let displaySpellIndex = ArrayUtilities.findIndex( this.#data?.triggers, f => f.triggerId === displaySpellBeingCastTrigger.triggerId );
        if ( displaySpellIndex > -1 ) {
            this.#data.triggers[ displaySpellIndex ] = displaySpellBeingCastTrigger;
        } else {
            this.#data.triggers.push( displaySpellBeingCastTrigger );
            this.storeDataFile( this.#data );
        }

        let clearAllIndex = ArrayUtilities.findIndex( this.#data?.triggers, f => f.triggerId === clearAllTrigger.triggerId );
        if ( clearAllIndex > -1 ) {
            this.#data.triggers[ clearAllIndex ] = clearAllTrigger;
        } else {
            this.#data.triggers.push( clearAllTrigger );
            this.storeDataFile( this.#data );
        }

        let captureZoneIndex = ArrayUtilities.findIndex( this.#data?.triggers, f => f.triggerId === captureZoneTrigger.triggerId );
        if ( captureZoneIndex > -1 ) {
            this.#data.triggers[ captureZoneIndex ] = captureZoneTrigger;
        } else {
            this.#data.triggers.push( captureZoneTrigger );
            this.storeDataFile( this.#data );
        }

        // Beta builds let the user create their own Push Recap trigger in a folder of their
        // choice.  While that one is on, keep it and skip the bundled copy, or one emote opens
        // two windows.  A switched-off one doesn't count, so Push Recap still works.
        const hasUserPushRecapTrigger = this.#data.triggers.some( trigger => {
            return !trigger.predefined && trigger.enabled !== false
                && trigger.actions?.some( action => {
                    return ( action.actionType === ActionTypes.Features && action.featureKey === pushRecapFeatureKey )
                        || action.actionType === legacyPushRecapActionType;
                } );
        } );
        const pushRecapIndex = ArrayUtilities.findIndex( this.#data?.triggers, f => f.triggerId === pushRecapTrigger.triggerId );
        if ( pushRecapIndex > -1 ) {
            if ( hasUserPushRecapTrigger ) {
                this.#data.triggers.splice( pushRecapIndex, 1 );
                this.storeDataFile( this.#data );
            } else {
                this.#data.triggers[ pushRecapIndex ] = pushRecapTrigger;
            }
        } else if ( !hasUserPushRecapTrigger ) {
            this.#data.triggers.push( pushRecapTrigger );
            this.storeDataFile( this.#data );
        }

    }









    
    /**
     * Finds all orphaned triggers and moves them to an Orphaned Triggers folder.
     */
    findOrphanedTriggers() {
        this.#data.triggers.forEach( trigger => {
            if ( !trigger.predefined ) {
                let folder = this.findFolderById( this.#data.folders, trigger.folderId );
                if ( !folder ) {
                    this.#orphanedFound = true;
                    // Find the orphaned triggers folder, and create it if it doesn't exist.
                    let orphanFolder = this.findOrphanedTriggerFolder();

                    trigger.folderId = orphanFolder.folderId;
                    
                }
            }
        } );
    }









    
    /**
     * Returns the orphaned trigger folder.  If the folder does not exist, it is created.
     * 
     * @returns {TriggerFolder}
     */
    findOrphanedTriggerFolder() {
        const name = 'Orphaned Triggers';
        let i = this.#data.folders.findIndex( f => f.name === name );
            
        if ( i < 0 ) {
            let orphanFolder = new TriggerFolder();

            orphanFolder.folderId = nanoid();
            orphanFolder.name = name;
            orphanFolder.expanded = false;
            orphanFolder.active = true;
            orphanFolder.comments = 'Container for orphaned triggers.';
            orphanFolder.children = [];

            this.#data.folders.push( orphanFolder );
            this.updateFolders( this.#data.folders );
        }

        return this.#data.folders.find( f => f.name === name );
    }










    /**
     * Finds the specified folder, returns undefined if not found.
     * 
     * @returns {TriggerFolder | undefined}
     * 
     * @param {TriggerFolder[]} folders The source to search for folder id.
     * @param {string} folderId The id of the folder to find.
     */
    findFolderById( folders, folderId ) {
        for ( let i = 0; i < folders?.length; i++ ) {
            if ( folders[ i ].folderId === folderId ) {
                return folders[ i ];
            } else if ( folders[ i ]?.children?.length > 0 ) {
                let found = this.findFolderById( folders[ i ].children, folderId );
                if ( found ) {
                    return found;
                }
            }
        }
    }










    /**
     * Attaches store events to ipc main and dispatches react events to the main window.
     * 
     * @param {ForwardRef} mainWindowRef The main window of the application.
     * @param {function} sendTick The send tick method.
     * @param {FilesDatabaseStore} fileStore The file store.
     * @param {UserPreferencesStore} userPreferences The overlay store.
     * @param {{ find: ( overlayId: string ) => object }} [overlayDatabase] The overlay store, so a
     * shared overlay that already exists here is not asked for.
     */
    attachIpcEvents( mainWindowRef, sendTick, fileStore, userPreferences, overlayDatabase ) {

        _fileStore = fileStore;
        _userPreferences = userPreferences;
        _overlayDatabase = overlayDatabase;

        ipcMain.handle( 'trigger:get:full-name', ( event, triggerId ) => {
            if ( triggerId ) {
                return this.getTriggerFullName( triggerId );
            }
            return undefined;
        } );

        ipcMain.handle( 'trigger:get:history', ( event, triggerId ) => {
            let successful = successfulTriggerExecutions?.filter( f => f.triggerId === triggerId ) ?? [];
            let failed = failedTriggerExecutions?.filter( f => f.triggerId === triggerId ) ?? [];
            let exceptions = exceptionHistory?.filter( f => f.triggerId === triggerId ) ?? [];

            return {
                successful: _.orderBy( successful, [ 'timestamp' ], [ 'asc' ] ),
                failed: _.orderBy( Array.prototype.concat( failed, exceptions ), [ 'timestamp' ], [ 'asc' ] )
            };
        } );

        ipcMain.handle( 'trigger:get:history:all', ( event ) => {

            return {
                successful: _.orderBy( successfulTriggerExecutions ?? [], [ 'timestamp' ], [ 'asc' ] ),
                exceptions: _.orderBy( exceptionHistory ?? [], [ 'timestamp' ], [ 'asc' ] )
            };

        } );

        ipcMain.on( 'trigger:clear:history:all', ( event ) => {
            
            successfulTriggerExecutions = [];
            failedTriggerExecutions = [];
            exceptionHistory = [];

            this.storeDataFile( this.#data );
            event.sender.send( 'trigger:clear:history:all' );
        } );

        ipcMain.on( 'trigger:batch-history',
            /**
             * Stores the given batch history.
             * 
             * @param {any} event The event args.
             * @param {{successful: string, failed: string}} data The data to process.
             */
            async ( event, data ) => {
                /** @type {TriggerParseHistoryModel[]} */
                let successful = _.orderBy( data.successful ?? [], [ 'timestamp' ], [ 'asc' ] );
                /** @type {TriggerParseHistoryModel[]} */
                let failed = _.orderBy( data.failed ?? [], [ 'timestamp' ], [ 'asc' ] );
                /** @type {TriggerParseHistoryModel[]} */
                let exceptions = _.orderBy( data.exceptions ?? [], [ 'timestamp' ], [ 'asc' ] );

                successfulTriggerExecutions = Array.prototype.concat( successfulTriggerExecutions, successful );
                failedTriggerExecutions = Array.prototype.concat( failedTriggerExecutions, failed );
                exceptionHistory = Array.prototype.concat( exceptionHistory, exceptions );

                if (successfulTriggerExecutions.length > userPreferences.logRetentionCount) {
                    successfulTriggerExecutions.splice( 0, successfulTriggerExecutions.length - userPreferences.logRetentionCount );
                }
                if ( failedTriggerExecutions.length > userPreferences.logRetentionCount ) {
                    failedTriggerExecutions.splice( 0, failedTriggerExecutions.length - userPreferences.logRetentionCount );
                }
                if ( exceptionHistory.length > userPreferences.logRetentionCount ) {
                    exceptionHistory.splice( 0, exceptionHistory.length - userPreferences.logRetentionCount );
                }
                

                mainWindowRef.reference.webContents.send( 'trigger:batch:parse-history', { successful: successful, exceptions: exceptions } );
                event.sender.send( 'trigger:batch:complete', null );

            } );

        ipcMain.on( 'trigger:mass-create',
            /**
             * Creates the givne list of triggers.
             * 
             * @param {any} event Event args.
             * @param {Trigger[]} triggers The list of triggers to create.
             */
            ( event, triggers ) => {
                let triggerIds = [];
                for ( let i = 0; i < triggers?.length; i++ ) {
                    sanitizeTriggerIcons( triggers[ i ] );
                    triggerIds.push( this.add( triggers[ i ], i === triggers.length - 1 ) );
                }
                event.sender.send( 'trigger:mass-create', triggerIds );
                sendTick();
            } );

        ipcMain.on( 'trigger:create', ( event, trigger ) => {
            let triggerId = this.add( trigger );
            event.sender.send( 'trigger:create', triggerId );
            sendTick();
        } );

        // handle() pairs each reply with its own invoke() call, so overlapping requests never mix.
        ipcMain.handle( 'trigger:get', ( event, triggerId ) => {
            if ( triggerId != null && triggerId.length > 0 ) {
                return this.find( triggerId );
            }
            return this.getAll();
        } );

        ipcMain.on( 'trigger:update', ( event, trigger ) => {
            let updated = this.update( trigger );
            event.sender.send( 'trigger:update', updated );
            sendTick();
        } );

        ipcMain.on( 'trigger:update:batch', ( event, triggers ) => {
            let failed = this.updateAll( triggers );
            event.sender.send( 'trigger:update:batch', failed );
            sendTick();
        } );

        ipcMain.on( 'trigger:delete', ( event, triggerId ) => {
            let deleted = this.remove( triggerId );
            event.sender.send( 'trigger:delete', deleted );
            sendTick();
        } );

        ipcMain.handle( 'trigger:get:stored-variables', ( event, data ) => {
            return this.getVariableNames();
        } );

        ipcMain.handle( 'trigger:get:counters', ( event, data ) => {
            return this.getCounterNames();
        } );
        
        // Folder methods.
        ipcMain.on( 'folders:get', ( event, args ) => {
            event.sender.send( 'folders:get', this.getFolders() );
        } );

        ipcMain.on( 'folders:update', ( event, folders ) => {
            event.sender.send( 'folders:update', this.updateFolders( folders ) );
            sendTick();
        } );

        ipcMain.handle( 'trigger:search', ( event, args ) => {
            return this.searchTriggers( args.term, args.folderIds );
        } );

        ipcMain.on( 'trigger:search:properties', ( event, args ) => {
            event.sender.send( 'trigger:search:properties', this.searchTriggerProperties( args.phrase, args.speakText, args.displayText, args.clipboardText, args.name, args.comment ) );
        } );

        ipcMain.on( 'trigger:strict-search:duplicates', ( event, triggers ) => {
            event.sender.send( 'trigger:strict-search:duplicates', this.strictSearchDuplicates( triggers ) );
        } );
        
        ipcMain.on( 'zones:get:everquest', ( event, args ) => {
            event.sender.send( 'zones:get:everquest', _.uniq( eqZones ) );
        } );
        
        // Tag methods.
        ipcMain.on( 'tags:get', ( event, args ) => {
            event.sender.send( 'tags:get', this.getTags() );
        } );
        ipcMain.on( 'tags:create', ( event, tag ) => {
            event.sender.send( 'tags:create', this.createTag( tag ) );
            sendTick();
        } );
        ipcMain.on( 'tags:update', ( event, tag ) => {
            this.updateTag( tag );
            sendTick();
        } );
        ipcMain.on( 'tags:delete', ( event, tagId ) => {
            this.deleteTag( tagId );
            sendTick();
        } );

        // A throw must still answer. Without a reply, the window waits and its buttons stay off.
        ipcMain.on( 'pkg:install', ( event, pkg ) => {
            try {
                this.installTriggerPkg( pkg, event );
            } catch ( error ) {
                this.#replyInstallFailed( event, error );
                return;
            }
            this.emitInstalledIds();
        } );

        ipcMain.on( 'pkg:uninstall', ( event, packageId ) => {
            try {
                this.uninstallTriggerPkg( packageId );
                event.sender.send( 'pkg:uninstall', true );
            } catch ( error ) {
                log.error( 'Could not uninstall a trigger package.', error );
                event.sender.send( 'pkg:uninstall', false );
            }
        } );

        ipcMain.on( 'pkg:isInstalled', ( event, packageId ) => {
            // TODO: All possible methods should specify a contextual return key in the get methods.
            event.sender.send( `pkg:isInstalled:${packageId}`, this.isPackageInstalled( packageId ) );
        } );

        ipcMain.on( 'pkg:get:installed', ( event ) => {
            event.sender.send( 'pkg:get:installed', this.getInstalledPackages() );
        } );

        ipcMain.on( 'pkg:subscribe:installed:trigger-ids',
            /**
             * Returns a list of all trigger ids that have been installed 
             * through a package or share.
             * 
             * @param {Electron.IpcMainEvent} event The event args.
             */
            ( event ) => {
                installedIdSubscribers.push( event.sender );
                this.emitInstalledIds();
            } );

        // The receive dialog reads the share's triggers before they are installed, so it asks for
        // them to be cleaned first.
        ipcMain.on( 'quickShare:sanitize', ( event, quickShares ) => {
            const sanitizedShares = ( Array.isArray( quickShares ) ? quickShares : [] ).map( quickShare => {
                const repairReport = normalizeSharedModel( quickShare?.model, getShareLimits( quickShare ) );
                this.logShareRepairs( 'quickShare:sanitize', repairReport );
                return { model: repairReport.isUsable ? quickShare.model : null, repairReport: repairReport };
            } );

            event.sender.send( 'quickShare:sanitize', sanitizedShares );
        } );

        // The app window sends the finished report of an install, with the skipped sounds added.
        // The report is then written to the app log and the Nag console once, for every kind of
        // install.
        ipcMain.on( 'pkg:install-report', ( event, installReport ) => {
            this.logShareInstallReport( readReport( installReport ), mainWindowRef );
        } );

        ipcMain.on( 'quickShare:install', async ( event, quickShare ) => {
            const installResult = await this.installQuickshare( quickShare, event );
            event.sender.send( 'quickShare:install', installResult.installComplete, installResult.repairReport );
            this.emitInstalledIds();
        } );

        if ( this.#orphanedFound ) {
            mainWindowRef.whenReady( () => {
                setTimeout( () => {
                    mainWindowRef.reference.webContents.send( 'orphaned_trigger_warning', true );
                }, 5000 );
            } );
        }

    }










    /**
     * Returns a list of all installed package ids.
     */
    emitInstalledIds() {
        /** @type {string[]} */
        let installed = Array.prototype.concat( [], this.getInstalledPackages().map( f => f.packageId ), this.getInstalledQuickShares().map( f => f.quickShareId ) );

        let installedIds = [];
        this.#data.triggers.forEach( trigger => {
            if ( installed.includes( trigger.triggerId ) ) {
                installedIds.push( trigger.triggerId );
            }
        } );

        installedIdSubscribers.forEach( subscriber => {
            subscriber.send( 'pkg:get:installed:trigger-ids', installedIds );
        } );
    }










    /**
     * Returns a list of all tags.
     * 
     * @returns {Tag[]}
     */
    getTags() {
        return this.#data?.tags?.length > 0 ? this.#data.tags : [];
    }










    /**
     * Creates a new tag.
     * 
     * @returns {string} Returns the id of the new tag.
     * 
     * @param {Tag} tag The new tag.
     */
    createTag( tag ) {

        if ( StringUtilities.isNullOrWhitespace( tag?.name ) ) {
            throw 'Argument Invalid: Name required.';
        }

        tag.tagId = tag.tagId ? tag.tagId : nanoid();

        this.#data?.tags.push( tag );
        this.storeDataFile( this.#data );
        
        return tag.tagId;
    }










    /**
     * Updates an existing tag.
     * 
     * @param {Tag} tag The tag.
     */
    updateTag( tag ) {

        if ( StringUtilities.isNullOrWhitespace( tag?.name ) ) {
            throw 'Argument Invalid: Name required.';
        }

        if ( this.#data?.tags?.length > 0 ) {
            let i = _.findIndex( this.#data.tags, t => t.tagId === tag.tagId );
    
            this.#data.tags[ i ].name = tag.name;
            this.#data.tags[ i ].description = tag.description;
        }

        this.storeDataFile( this.#data );
    }










    /**
     * Removes the specified tag.
     * 
     * @param {string} tagId The id of the desired tag.
     */
    deleteTag( tagId ) {

        if ( StringUtilities.isNullOrWhitespace( tagId ) ) {
            throw 'Argument Invalid: Tag Id required.';
        }

        if ( this.#data?.tags?.length > 0 ) {
            let tagIndex = _.findIndex( this.#data.tags, t => t.tagId === tagId );
            
            if ( this.#data.triggers?.length > 0 ) {
                
                for ( let trigIndex = 0; trigIndex < this.#data.triggers.length; trigIndex++ ) {
                    let trigTagIndex = this.#data.triggers[ trigIndex ].tagIds.indexOf( tagId );

                    if ( trigTagIndex > -1 ) {
                        this.#data.triggers[ trigIndex ].tagIds.splice( trigTagIndex, 0 );
                    }

                }

            }

            this.#data.tags.splice( tagIndex, 0 );
            this.storeDataFile( this.#data );
        }
    }










    /**
     * Returns a list of all folders.
     * 
     * @returns {TriggerFolder[]}
     */
    getFolders() {
        return this.#data?.folders?.length > 0 ? this.#data.folders : [];
    }










    /**
     * Updates the store of trigger folders.
     * 
     * @param {TriggerFolder[]} folders The updated folders hierarchy.
     */
    updateFolders( folders ) {
        this.applyFolderIds( folders );
        this.#data.folders = folders;

        // Save changes to the data.
        this.processPredefinedTriggers();
        this.storeDataFile( this.#data );
        
        return this.#data.folders;
    }










    /**
     * Applies folder ids to all folders in the given heirarchy.
     * 
     * @param {TriggerFolder[]} folders The folder hierarchy.
     */
    applyFolderIds( folders ) {
        for ( let i = 0; i < folders?.length; i++ ) {
            if ( folders[ i ].children?.length > 0 ) {
                this.applyFolderIds( folders[ i ].children );
            }

            folders[ i ].folderId = folders[ i ].folderId == null ? nanoid() : folders[ i ].folderId;
            folders[ i ].folderConditions?.forEach( f => f.conditionId = f.conditionId ? f.conditionId : nanoid() );
        }
    }










    /**
     * Adds the given trigger to the store.
     * 
     * @returns {string} Returns the generated trigger id.
     * 
     * @param {Trigger} trigger The trigger to add to the store.
     * @param {boolean?} storeData If true, saves changes to the data file.
     */
    add( trigger, storeData ) {
        storeData = storeData === false ? false : true;
        // Init the triggers array.
        this.#data.triggers = this.#data.triggers ? this.#data.triggers : [];

        // Generate a new id for the trigger.
        trigger.triggerId = trigger.triggerId ? trigger.triggerId : nanoid();
        trigger.actions?.forEach( f => f.actionId = f.actionId ? f.actionId : nanoid() );
        trigger.capturePhrases?.forEach( f => f.phraseId = f.phraseId ? f.phraseId : nanoid() );
        trigger.conditions?.forEach(f => f.conditionId = f.conditionId ? f.conditionId : nanoid() );

        // Add it to the store.
        this.#data.triggers.push( trigger );

        if ( storeData ) {
            // Save changes to the data.
            this.processPredefinedTriggers();
            this.storeDataFile( this.#data );

            // Execute any callback functions for the on created event.
            onCreatedHandlers.forEach( fn => fn( trigger ) );
        }

        return trigger.triggerId;
    }









    
    /**
     * Removes the given trigger.
     * 
     * @param {Trigger} trigger The trigger to remove.
     */
    removeTrigger( trigger ) {
        if ( this.#data?.triggers?.length > 0 ) {

            // Find the index of the trigger.
            let i = _.findIndex( this.#data.triggers, ( e ) => e.triggerId === trigger.triggerId );

            // Remove the trigger by index.
            return this.removeIndex( i );

        }
    }









    
    /**
     * Removes the specified trigger.
     * 
     * @param {string} triggerId The trigger to remove.
     */
    remove( triggerId ) {
        if ( this.#data?.triggers?.length > 0 ) {

            // Find the index of the trigger.
            let i = _.findIndex( this.#data.triggers, ( e ) => e.triggerId === triggerId );

            // Remove the trigger by index.
            return this.removeIndex( i );

        }
    }
    








    
    /**
     * Removes the trigger at the specified index.
     * 
     * @param {number} i The index of the trigger to remove.
     */
    removeIndex( i ) {
        if ( this.#data?.triggers?.length > i ) {

            // Remove the trigger by index.
            let removed = this.#data.triggers.splice( i, 1 );

            // Save the changes to the data.
            this.processPredefinedTriggers();
            this.storeDataFile( this.#data );

            onRemovedHandlers.forEach( fn => fn( removed[ 0 ] ) );

            // Return true if at least 1 item was removed.
            return removed?.length > 0;
        }
    }
    








    
    /**
     * Returns the trigger with the given id.
     * 
     * @param {string} triggerId The trigger id of the desired trigger.
     */
    find( triggerId ) {

        // Find the index of the trigger by Id.
        let i = _.findIndex( this.#data.triggers, ( e ) => e.triggerId === triggerId );

        // If the index is valid, then return the found trigger.
        if ( i > -1 && i < this.#data?.triggers?.length ) {
            return this.#data.triggers[ i ];
        }
    }










    /**
     * Updates the given trigger in the store.
     * 
     * @returns {boolean} Returns true if the trigger was updated.
     * 
     * @param {TriggerModel} trigger The trigger to update.
     * @param {boolean?} storeData If true, saves changes to the data file.
     */
    update( trigger, storeData ) {
        storeData = storeData === false ? false : true;
        trigger.actions?.forEach( f => f.actionId = f.actionId ? f.actionId : nanoid() );
        trigger.capturePhrases?.forEach( f => f.phraseId = f.phraseId ? f.phraseId : nanoid() );
        trigger.conditions?.forEach( f => f.conditionId = f.conditionId ? f.conditionId : nanoid() );

        // Find the index of the trigger by Id.
        let i = _.findIndex( this.#data.triggers, ( e ) => e.triggerId === trigger.triggerId );

        // If the index is valid, then update the found trigger.
        if ( i > -1 && i < this.#data?.triggers?.length ) {
            this.#data.triggers[ i ] = trigger;

            if ( storeData ) {
                // Save changes to the data.
                this.processPredefinedTriggers();
                this.storeDataFile( this.#data );
            }

            return true;
        } else {
            return false;
        }
        
    }
    









    /**
     * Syncs all triggers with the given list, updating existing triggers, creating new triggers, and removing triggers not in this list.
     * 
     * @returns {Trigger[]} Returns a list of triggers that failed to update.
     * 
     * @param {Trigger[]} triggers The triggers to update.
     */
    updateAll( triggers ) {
        
        /** @type {Trigger[]} */
        let failed = [];

        let existingIds = triggers.map( f => f.triggerId );
        this.#data.triggers = this.#data.triggers.filter( f => existingIds.indexOf( f.triggerId ) > -1 );

        triggers.forEach( trigger => {
            if ( StringUtilities.isNullOrWhitespace( trigger.triggerId ) ) {
                let newId = this.add( trigger, false );
                
                if ( StringUtilities.isNullOrWhitespace( newId ) ) {
                    failed.push( trigger );
                } else {
                    trigger.triggerId = newId;
                }

            } else {
                if ( !this.update( trigger, false ) ) {
                    failed.push( trigger );
                }
            }
        } );

        // Save changes to the data.
        this.processPredefinedTriggers();
        this.storeDataFile( this.#data );

        return failed;
    }










    /**
     * Returns a list of triggers predicate returns truthy for.
     * 
     * @param {(x: Trigger) => true} fn The predicate trigger returns truthy for.
     */
    filter( fn ) {
        return _.filter( this.#data.triggers, fn );
    }









    
    /**
     * Returns all triggers.
     */
    getAll() {
        return this.#data.triggers;
    }










    /**
     * Returns all variable names.
     * @returns {string[]}
     */
    getVariableNames() {
        let variables = [];
        this.#data?.triggers?.forEach( trigger => {
            trigger.actions?.forEach( action => {
                if ( action.actionType === ActionTypes.StoreVariable ) {
                    variables.push( action.variableName );
                }
            } );
        } );
        return variables;
    }










    /**
     * Returns all counter names.
     * @returns {string[]}
     */
    getCounterNames() {
        let counters = [];
        this.#data?.triggers?.forEach( trigger => {
            trigger.actions?.forEach( action => {
                if ( action.actionType === ActionTypes.Counter ) {
                    counters.push( action.displayText );
                }
            } );
        } );
        return counters;
    }
    








    
    /**
     * Removes the given list of triggers.
     * 
     * @param {Trigger[]} triggers The triggers to remove.
     */
    removeRange( triggers ) {
        if ( this.#data?.triggers?.length > 0 ) {

            // Remove all triggers that satisfy the condition.
            _.remove( this.#data.triggers, ( f ) => {
                // If the Id of the current trigger exists in the given list of triggers.
                _.some( triggers, ( x ) => x.triggerId == f.triggerId );
            } );

            // Save the changes to the data.
            this.processPredefinedTriggers();
            this.storeDataFile( this.#data );
        }
    }










    /**
     * Searches through all triggers trying to find any match.  This is a fuzzy 
     * search and the results are given in order of best match on top.
     * 
     * @returns {TriggerModel[]} Returns a list of matched triggers.
     * 
     * @param {string} term The search term to query.
     * @param {string[]} folderIds If provided, only returns triggers that exist in a folder in this list.
     */
    searchTriggers( term, folderIds ) {
        let fuse = new Fuse( this.#data.triggers, fuseOptions_tags );

        let results = fuse.search( term );


        if ( results && results.length > 0 ) {

            let scoreLimit = 0.85;
            let scores = _.map( results, item => item.score );
            let minScore = _.min( scores );

            if ( minScore < 0.35 ) {
                scoreLimit = 0.35;
            } else if ( minScore < 0.50 ) {
                scoreLimit = 0.50;
            }

            return _.map( results, fuseResult => {
                let item = fuseResult.item;
                item.score = fuseResult.score;
                item.refIndex = fuseResult.refIndex;
                return item;
            } ).filter( item => {
                if ( folderIds == null || folderIds.length == 0 ) {
                    return item.score <= scoreLimit;
                } else {
                    return folderIds.indexOf( item.folderId ) > -1 && item.score <= scoreLimit;
                }
            } );

        } else {
            return [];
        }
    }










    /**
     * Returns a map of trigger id to list of duplicate/existing trigger ids.
     * 
     * @returns {DuplicateTriggerAction[]}
     * 
     * @param {Trigger[]} triggers The list of triggers to check if duplicates already exist.
     */
    strictSearchDuplicates( triggers ) {
        
        // 2. We need a quicker duplicate check function.  To that end, we really only care if we're actually getting the same trigger multiple times.  Even moreso, that we're not getting duplicate timers and god forbid speaking alerts.
        //  a. Here are some examples: Your skin freezes over => skin freeze, this will both operate with each other.  However, we really only care if the actions are also the same actions taken.  Not that the text/timer is the same, but they're both speaking actions?
        //  b. We should also limit the results by the conditions, if the two triggers are in different zones then they won't conflict.
        //  c. We need to send the entire list of trigger objects to the back-end for checking, and possibly spin up a new thread that performs the checks, and sends back status updates (0%-100% complete).
    
        // More example thoughts:
        // Sequentials, if gina capture matches any of the sequence.  The gina trigger will still fire even though the sequential may not if the first phrase was not captured.

        /** @type {DuplicateTriggerAction[]} */
        let output = [];

        for ( let i = 0; i < triggers?.length; i++ ) {
            const subject = triggers[ i ];

            // output[ subject.triggerId ] = [];

            // First, let's search through the given triggers for duplicates.
            for ( let ii = 0; ii < triggers?.length; ii++ ) {
                const target = triggers[ ii ];
                if ( target.triggerId !== subject.triggerId ) {
                    let duplicates = this.getDuplicateActions( subject, target, 'gina' );
                    if ( duplicates?.length > 0 ) {
                        output = Array.prototype.concat( output, duplicates );
                    }
                }
            }

            // TODO: We may want to make this an option in the future.
            // // Finally, let's search through the trigger db
            // for ( let ii = 0; ii < this.#data.triggers?.length; ii++ ) {
            //     const target = this.#data.triggers[ ii ];
            //     if ( target.triggerId !== subject.triggerId ) {
            //         let duplicates = this.getDuplicateActions( subject, target, 'nag' );
            //         if ( duplicates?.length > 0 ) {
            //             output = Array.prototype.concat( output, duplicates );
            //         }
            //     }
            // }
        }

        return output;
    }










    /**
     * Returns matching duplicate trigger actions.
     * 
     * @returns {DuplicateTriggerAction[]}
     * 
     * @param {Trigger} subject If duplicates are found, the subject will be the trigger reported as invalid.
     * @param {Trigger} target The target trigger is scanned against the actions and phrases of subject for possible duplicate actions.
     * @param {'gina'|'nag'} storeLocation
     */
    getDuplicateActions( subject, target, storeLocation ) {
        
        /** @type {DuplicateTriggerAction[]} */
        let output = [];

        // Check conditions, if subject or target contains no conditions then possible duplicate actions can be executed.
        if ( subject.conditions?.length > 0 && target.conditions?.length > 0 ) {
            let match = false;

            for ( let i = 0; i < subject.conditions.length; i++ ) {
                const subjectCondition = subject.conditions[ i ];

                for ( let j = 0; j < subject.conditions.length; j++ ) {
                    const targetCondition = subject.conditions[ j ];
                    if ( subjectCondition.conditionType === targetCondition.conditionType && subjectCondition.conditionType !== TriggerConditionTypes.VariableValue && subjectCondition.variableName === targetCondition.variableName ) {
                        let subjectValues = subjectCondition.variableValue.indexOf( '|' ) > -1 ? subjectCondition.variableValue.split( /|/gi ) : [ subjectCondition.variableValue ];
                        let targetValues = targetCondition.variableValue.indexOf( '|' ) > -1 ? targetCondition.variableValue.split( /|/gi ) : [ targetCondition.variableValue ];
                        for ( let k = 0; k < subjectValues.length; k++ ) {
                            // If the subject and target have a condition against the same variable, and a value in the subject condition can match a value in the target condition, then there exists the possible duplicate action execution.
                            if ( targetValues.indexOf( subjectValues[ k ] ) > -1 ) {
                                match = true;
                            }
                        }
                    }
                }
            }
            
            if ( !match ) {
                return false;
            }
        }

        for ( let i = 0; i < subject.capturePhrases?.length; i++ ) {
            const phrase = subject.capturePhrases[ i ];
            
            if ( StringUtilities.isNullOrWhitespace( phrase.phrase ) ) {
                continue;
            }

            for ( let j = 0; j < subject.actions?.length; j++ ) {
                const action = subject.actions[ j ];

                if ( action.phrases.indexOf( phrase.phraseId ) > -1 ) {
                    // If phrase triggers action, then check for duplicates
                    for ( let ti = 0; ti < target.capturePhrases?.length; ti++ ) {
                        const targetPhrase = target.capturePhrases[ ti ];
                        
                        let targetDuplicates = new DuplicateTriggerAction();

                        targetDuplicates.triggerId = subject.triggerId;
                        targetDuplicates.phrase = phrase.phrase;
                        targetDuplicates.subjectAction = action;
                        targetDuplicates.actions = [];

                        let ap = phrase.useRegEx ? phrase.phrase.replace( /^\^|\$$/gi, '' ) : phrase.phrase;
                        let tp = targetPhrase.useRegEx ? targetPhrase.phrase.replace( /^\^|\$$/gi, '' ) : targetPhrase.phrase;
                        if ( ap.indexOf( tp ) > -1 || tp.indexOf( ap ) > -1 ) {
                            // If target has a phrase that will/could trigger off of the same phrase, check the target actions.
                            for ( let tj = 0; tj < target.actions?.length; tj++ ) {
                                const targetAction = target.actions[ tj ];

                                if ( targetAction.actionType === action.actionType ) {
                                    // If similar phrases can trigger the same action type, then we have a possible duplicate.
                                    targetDuplicates.actions.push( new OwnedTriggerAction( target.triggerId, target.name, targetPhrase.phrase, storeLocation, targetAction ) );
                                }
                            }
                        }

                        if ( targetDuplicates.actions?.length > 0 ) {
                            output.push( targetDuplicates );
                        }
                    }
                }

            }

        }

        return output;
    }










    /**
     * Searches through all triggers trying to find any match.  This is a fuzzy 
     * search and the results are given in order of best match on top.
     * 
     * @returns {TriggerModel[]} Returns a list of matched triggers.
     * 
     * @param {string | string[]} phrase The phrase text to query.
     * @param {string | string[]} speakText The TTS text to query.
     * @param {string | string[]} displayText The display text to query.
     * @param {string | string[]} clipboardText The clipboard text to query.
     * @param {string} name The clipboard text to query.
     * @param {string} comments The clipboard text to query.
     */
    searchTriggerProperties( phrase, speakText, displayText, clipboardText, name, comments ) {

        let fuse_name = new Fuse( this.#data.triggers, fuseOptions_names );
        let fuse_comment = new Fuse( this.#data.triggers, fuseOptions_comments );
        let fuse_phrase = new Fuse( this.#data.triggers, fuseOptions_phrases );
        let fuse_speak = new Fuse( this.#data.triggers, fuseOptions_speak );
        let fuse_displayText = new Fuse( this.#data.triggers, fuseOptions_displayText );
        let fuse_clipboard = new Fuse( this.#data.triggers, fuseOptions_clipboard );
        
        /**
         * @type {{item: TriggerModel, refIndex: number, score?: number, matches?: ReadonlyArray<any>}[]}
         */
        let results = [];

        results = results.concat( fuse_name.search( name ) );
        results = results.concat( fuse_comment.search( comments ) );

        phrase = phrase instanceof Array ? phrase : [ phrase ];
        phrase.forEach( p => results = results.concat( fuse_phrase.search( p ) ) );

        speakText = speakText instanceof Array ? speakText : [ speakText ];
        speakText.forEach( p => results = results.concat( fuse_speak.search( p ) ) );

        displayText = displayText instanceof Array ? displayText : [ displayText ];
        displayText.forEach( p => results = results.concat( fuse_displayText.search( p ) ) );

        clipboardText = clipboardText instanceof Array ? clipboardText : [ clipboardText ];
        clipboardText.forEach( p => results = results.concat( fuse_clipboard.search( p ) ) );

        if ( results && results.length > 0 ) {

            let scoreLimit = 0.85;
            let scores = _.map( results, item => item.score );
            let minScore = _.min( scores );

            // if ( minScore < 0.35 ) {
            //     scoreLimit = 0.35;
            // } else if ( minScore < 0.50 ) {
            //     scoreLimit = 0.50;
            // }

            return _.uniq( _.map( results, fuseResult => {
                let item = fuseResult.item;
                item.score = fuseResult.score;
                item.refIndex = fuseResult.refIndex;
                return item;
            } ).filter( item => item.score <= scoreLimit ), t => t.triggerId );

        } else {
            return [];
        }
    }










    /**
     * Returns true if the specified package is installed.
     * 
     * @param {string} packageId The id of the package.
     */
    isPackageInstalled( packageId ) {
        return this.#data.installedPackages.findIndex( f => f.packageId === packageId ) > -1;
    }









    
    /**
     * Installs the given trigger packages.
     * 
     * @deprecated Do not use this.
     * 
     * @param {TriggerPackageMetaModel[]} pkgs The packages to install.
     */
    installTriggerPackages( pkgs ) {
        pkgs?.forEach( pkg => this.installTriggerPackage( pkg ) );
    }










    /**
     * Ensures that the package overlays are installed.
     * 
     * @remarks Install is a bad choice here, when a package overlay is 
     *  missing, it is sent to the main window with the intent to have the user 
     *  step through creating a matching overlay.  Once all overlays have a 
     *  matching overlay in user data, then the package can be installed.
     * 
     * @param {string} packageId The package id.
     * @param {OverlayWindow[]} packageOverlays The packaged overlays.
     * @param {{detrimentalOverlayId: string, beneficialOverlayId: string, textOverlayId: string}} defaultOverlayIds The package source default overlay ids.
     * @param {Electron.Size} packagePrimaryDisplaySize The original event args.
     * @param {Electron.IpcMainEvent} event The original event args.
     * @param {(overlayMap: Record<string, string>) => void} callback The callback function executed after all overlay maps have been completed.
     * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps for the
     * overlay values, the server caps when left out.
     * @param {() => void} [onCancelled] Runs when the user cancels the overlay choice. The install
     * stops and nothing is saved. Without it, a cancel is not sent and the install waits forever.
     */
    installPackagedOverlays(
        packageId, packageOverlays, defaultOverlayIds, packagePrimaryDisplaySize, event, callback, limits = serverShareLimits,
        onCancelled = null
    ) {
        // The overlays come from a share, so every value is checked before it is used.
        const cleanedOverlayInput = normalizeSharedOverlayInput( packageOverlays, defaultOverlayIds, packagePrimaryDisplaySize, limits );
        packageOverlays = cleanedOverlayInput.packageOverlays;
        defaultOverlayIds = cleanedOverlayInput.defaultOverlayIds;
        packagePrimaryDisplaySize = cleanedOverlayInput.primaryDisplaySize;

        // No prototype, so an id such as toString never reads an inherited member.
        const overlayMap = Object.assign( Object.create( null ), this.#data.packageOverlayMap );
        
        let finalize = () => {
            this.#data.packageOverlayMap = overlayMap;
            this.#data.packageOverlays = this.#data.packageOverlays ? this.#data.packageOverlays : {};
            this.#data.packageOverlays[ packageId ] = packageOverlays?.map( f => f.overlayId ) ?? [];
            this.storeDataFile( this.#data );
        }

        // A share without a default id must not write a key named "undefined".
        if ( defaultOverlayIds.detrimentalOverlayId ) {
            overlayMap[ defaultOverlayIds.detrimentalOverlayId ] = _userPreferences.detrimentalOverlayId;
        }
        if ( defaultOverlayIds.beneficialOverlayId ) {
            overlayMap[ defaultOverlayIds.beneficialOverlayId ] = _userPreferences.beneficialOverlayId;
        }
        // This was added after the original feature and may be null for older trigger packages.
        overlayMap[ defaultOverlayIds.textOverlayId ? defaultOverlayIds.textOverlayId : _userPreferences.alertOverlayId ] = _userPreferences.alertOverlayId;
        
        // A share made from this profile (or a copy of it) carries overlays that still exist here
        // under the same id. Only the defaults and earlier prompts were checked before, so such an
        // overlay was reported missing even though the user already has it.
        packageOverlays?.forEach( packageOverlay => {
            const isUnmapped = overlayMap[ packageOverlay.overlayId ] === null || overlayMap[ packageOverlay.overlayId ] === undefined;
            if ( isUnmapped && _overlayDatabase?.find( packageOverlay.overlayId ) ) {
                overlayMap[ packageOverlay.overlayId ] = packageOverlay.overlayId;
            }
        } );

        let missingOverlays = packageOverlays?.filter( f => overlayMap[ f.overlayId ] == null ) ?? [];
        let myDisplaySize = screen.getPrimaryDisplay().size;
        // Without the size of the sharer's display there is nothing to scale by, so the ratio is 1.
        const sizeRatio = {
            heightRatio: packagePrimaryDisplaySize ? myDisplaySize.height / packagePrimaryDisplaySize.height : 1,
            widthRatio: packagePrimaryDisplaySize ? myDisplaySize.width / packagePrimaryDisplaySize.width : 1,
        };
        
        let installOverlay =
            /**
             * Execute the process for installing trigger overlays.
             * 
             * @param {number} i The index of the overlay.
             */
            ( i ) => {

                if ( i < missingOverlays.length ) {
                    // If we still have more overlays to process, then send that to the sender.
                    // Each listener removes the other. A cancelled install then leaves no listener.
                    // A later install of the same overlay cannot get a wrong answer.
                    const mappedChannel = `trigger:missing-overlay:${missingOverlays[ i ].overlayId}`;
                    const cancelChannel = `trigger:missing-overlay-cancel:${missingOverlays[ i ].overlayId}`;
                    const onOverlayMapped = ( event, userOverlayId ) => {
                        ipcMain.removeListener( cancelChannel, onOverlayCancelled );
                        overlayMap[ missingOverlays[ i ].overlayId ] = userOverlayId;
                        installOverlay( i + 1 );
                    };
                    const onOverlayCancelled = () => {
                        ipcMain.removeListener( mappedChannel, onOverlayMapped );
                        if ( onCancelled !== null ) {
                            onCancelled();
                        }
                    };
                    ipcMain.once( mappedChannel, onOverlayMapped );
                    if ( onCancelled !== null ) {
                        ipcMain.once( cancelChannel, onOverlayCancelled );
                    }

                    if ( packagePrimaryDisplaySize ) {
                        // Because the origin of the renderer is at the top left 
                        // corner of the primary display, these calculations can be 
                        // simplified. If the bounds of the overlay extend past the 
                        // bounds of the primary display, we need to just center 
                        // the new display, otherwise we can adjust by ratio to 
                        // place the copied overlay in the same relative location.

                        let extendsPastHorizontalBounds = missingOverlays[ i ].x < 0 || missingOverlays[ i ].x > ( packagePrimaryDisplaySize.width - missingOverlays[ i ].windowWidth );
                        let extendsPastVerticalBounds = missingOverlays[ i ].y < 0 || missingOverlays[ i ].y > ( packagePrimaryDisplaySize.height - missingOverlays[ i ].windowHeight );

                        if ( extendsPastHorizontalBounds || extendsPastVerticalBounds ) {
                            // Center the new overlay.
                            missingOverlays[ i ].windowWidth = missingOverlays[ i ].windowWidth * sizeRatio.widthRatio;
                            missingOverlays[ i ].windowHeight = missingOverlays[ i ].windowHeight * sizeRatio.heightRatio;
                            missingOverlays[ i ].x = ( myDisplaySize.width / 2 ) - ( missingOverlays[ i ].windowWidth / 2 );
                            missingOverlays[ i ].y = ( myDisplaySize.height / 2 ) - ( missingOverlays[ i ].windowHeight / 2 );

                        } else {
                            // Position relative to source display.
                            missingOverlays[ i ].x = missingOverlays[ i ].x * sizeRatio.widthRatio;
                            missingOverlays[ i ].y = missingOverlays[ i ].y * sizeRatio.heightRatio;
                            missingOverlays[ i ].windowWidth = missingOverlays[ i ].windowWidth * sizeRatio.widthRatio;
                            missingOverlays[ i ].windowHeight = missingOverlays[ i ].windowHeight * sizeRatio.heightRatio;

                        }
                    }
                    
                    event.sender.send( 'pkg:missing-overlay', missingOverlays[ i ] );

                } else {
                    // We're done, let's continue the normal process.
                    finalize();
                    callback( overlayMap );

                }
            
            };
        
        installOverlay( 0 );
    }









    
    /**
     * Writes a line to the log when a share was rejected. What was skipped or corrected in a share
     * that was accepted is logged with the finished install report, see logShareInstallReport.
     *
     * @param {string} source The name of the step that cleaned the share.
     * @param {object} repairReport The result of cleaning the share, with isUsable, failureReason
     * and skippedCount.
     */
    logShareRepairs( source, repairReport ) {
        if ( !repairReport.isUsable ) {
            log.warn( `[trigger-database:${source}] Share rejected (${repairReport.failureReason}); ${repairReport.skippedCount} trigger(s) skipped.` );
        }
    }










    /**
     * Writes the report of an install to the app log. It has one line for the install and one
     * warning for each trigger or sound that was skipped or corrected. It also sends the same
     * report to the Nag console, as a success line. When something was skipped or corrected, it
     * adds an expandable line that lists every item.
     *
     * @param {object | null} installReport The report, as read by readReport. Nothing is written
     * for a report that could not be read.
     * @param {ForwardRef} mainWindowRef The main window, which shows the console.
     */
    logShareInstallReport( installReport, mainWindowRef ) {
        if ( installReport === null ) {
            return;
        }

        buildReportLogLines( installReport, maxLoggedItemLines ).forEach( line => {
            if ( line.level === 'warn' ) {
                log.warn( line.text );
            } else {
                log.info( line.text );
            }
        } );

        const consoleLines = buildReportConsoleLines( installReport );

        if ( consoleLines.success !== null ) {
            mainWindowRef.reference?.webContents.send( 'console:success', Object.assign( { timestamp: new Date() }, consoleLines.success ) );
        }

        if ( consoleLines.problem !== null ) {
            mainWindowRef.reference?.webContents.send( 'console:error', Object.assign( { timestamp: new Date() }, consoleLines.problem ) );
        }
    }










    /**
     * Installs the given trigger package.
     * 
     * @note Files are installed in the Angular, prior to calling this function.
     * 
     * @param {TriggerPackageMetaModel} pkg The package to install.
     * @param {Electron.IpcMainEvent} event The event args.
     */
    installTriggerPkg( pkg, event ) {
        
        if ( this.#data.triggers === null || this.#data.triggers === undefined ) {
            throw 'Trigger database not loaded!';
        }

        // The package comes from a server, so its triggers are cleaned first.
        const repairReport = normalizeSharedModel( pkg?.model );
        this.logShareRepairs( 'installTriggerPkg', repairReport );

        if ( !repairReport.isUsable ) {
            event.sender.send( 'pkg:install', false, repairReport );
            return;
        }

        let defaultOverlayIds = {
            detrimentalOverlayId: pkg.model.detrimentalOverlayId,
            beneficialOverlayId: pkg.model.beneficialOverlayId,
            textOverlayId: pkg.model.textOverlayId,
        };

        this.installPackagedOverlays(
            pkg.triggerPackageId, pkg.model.packageOverlays, defaultOverlayIds, pkg.model.primaryDisplaySize, event,
            this.#guardInstallStep( event, overlayMap => {

            let triggerVersion = this.#data.installedPackages.find( f => f.packageId === pkg.triggerPackageId );

            if ( triggerVersion == null ) {
                triggerVersion = new TriggerPackageVersion();
                triggerVersion.packageId = pkg.triggerPackageId;

                // Add it to the store
                this.#data.installedPackages.push( triggerVersion );
            }

            triggerVersion.versionId = pkg.versionId;
            triggerVersion.timestamp = pkg.timestampDate;
            triggerVersion.name = pkg.name;
            triggerVersion.description = pkg.description;
            triggerVersion.author = pkg.author;
            triggerVersion.authorDiscord = pkg.authorDiscord;

            // First, update the overlay Ids to match their cooresponding values on
            // the client.
            pkg.model?.triggers?.forEach( pkgTrigger => {
                pkgTrigger.actions?.forEach( pkgAction => {

                    const endedTextOverlayId = overlayMap[ pkgAction.endedTextOverlayId ] ?? _userPreferences.alertOverlayId;
                    const endingSoonTextOverlayId = overlayMap[ pkgAction.endingSoonTextOverlayId ] ?? _userPreferences.alertOverlayId;

                    if ( pkgAction.actionType === ActionTypes.DisplayText ) {
                        pkgAction.overlayId = overlayMap[ pkgAction.overlayId ] ?? _userPreferences.alertOverlayId;
                    } else {
                        pkgAction.overlayId = overlayMap[ pkgAction.overlayId ];
                    }
                
                    pkgAction.endedTextOverlayId = endedTextOverlayId;
                    pkgAction.endingSoonTextOverlayId = endingSoonTextOverlayId;
                } );
            } );

            // Next, create the required folders, creating a folder map that maps 
            // folder ids to existing folders. If a folder does not exist,  it is 
            // created  using  the  folder  id  in  the trigger   package  folder.
            let folderMap = this.installPackageFolders( pkg.model?.folders );

            // TODO: We need to keep a trigger package id as an array of packages.  One reason is, if a trigger was only part of an installed package, and that package is uninstalled or the trigger is no longer part of that package, we are safe to remove it.
            // But we need to find a way to pull an updated list of trigger packages, and update the trigger package id array.
            // TODO: Would be nice, show what package(s) a trigger is in when viewing the trigger details.

            // // Next, remove any triggers that were installed by this package, and
            // // are no longer in this package.
            // let installedTriggers = this.#data.triggers.filter( f => f.packageId === pkg.triggerPackageId );
            // installedTriggers.forEach( installedTrigger => {
            //     if ( pkg.model?.triggers?.find( f => f.triggerId === installedTrigger.triggerId ) == null ) {
            //         // This trigger is no longer in the package, so remove it.
            //         this.#data.triggers.splice( this.#data.triggers.indexOf( installedTrigger ), 1 );
            //     }
            // } );

            // Sounds the updated triggers used before the update are checked afterwards.
            const incomingTriggerIds = new Set( ( pkg.model?.triggers ?? [] ).map( f => f.triggerId ) );
            const previousFileIds = this.#getAudioFileIds( this.#data.triggers.filter( f => incomingTriggerIds.has( f.triggerId ) ) );

            // Finally, install the triggers.
            const vacatedFolderIds = new Set();
            pkg.model?.triggers?.forEach( pkgTrigger => {
                vacatedFolderIds.add( this.installPackageTrigger( pkg.triggerPackageId, pkgTrigger, folderMap ) );
            } );
            this.removeEmptyFolders( vacatedFolderIds );

            // A sound that an update replaced, and nothing uses anymore, is only removed if a
            // package import created it.
            previousFileIds
                .filter( fileId => !this.#isAudioFileUsed( fileId ) )
                .forEach( fileId => _fileStore.deletePackageFile( fileId ) );

            // Save changes to the data.
            this.processPredefinedTriggers();
            this.storeDataFile( this.#data );
            
            event.sender.send( 'pkg:install', true, repairReport );
        } ), serverShareLimits, () => event.sender.send( 'pkg:install', false, repairReport ) );

    }










    /**
     * Wraps a step of a package install that runs after the user answers an overlay prompt. That
     * step runs from an IPC listener, so a throw there would not reach the handler of the install.
     *
     * @param {Electron.IpcMainEvent} event The event args of the install request.
     * @param {(overlayMap: Record<string, string>) => void} installStep The step to protect.
     */
    #guardInstallStep( event, installStep ) {
        return ( overlayMap ) => {
            try {
                installStep( overlayMap );
            } catch ( error ) {
                this.#replyInstallFailed( event, error );
            }
        };
    }










    /**
     * Logs a failed package install and answers the window without a report. The window reads the
     * missing report as a failure, so it can stop its busy state.
     *
     * @param {Electron.IpcMainEvent} event The event args of the install request.
     * @param {unknown} error The error that stopped the install.
     */
    #replyInstallFailed( event, error ) {
        log.error( 'Could not install a trigger package.', error );
        event.sender.send( 'pkg:install', false, null );
    }










    /**
     * Installs the given quickshare triggers, folders, and files.
     * 
     * @returns {Promise<{ installComplete: boolean, repairReport: object }>} Resolves when the
     * install is done, with how many triggers were corrected or skipped.
     *
     * @param {QuickShareMetaModel} quickShare The quickshare to install.
     * @param {Electron.IpcMainEvent} event The event args.
     */
    installQuickshare( quickShare, event ) {
        
        if ( this.#data.triggers === null || this.#data.triggers === undefined ) {
            throw 'Trigger database not loaded!';
        }

        // The quick share comes from a server or a file, so its triggers are cleaned first. Only
        // a share the main process read from a file gets the larger file limits.
        const shareLimits = getShareLimits( quickShare );
        const repairReport = normalizeSharedModel( quickShare?.model, shareLimits );
        this.logShareRepairs( 'installQuickshare', repairReport );

        if ( !repairReport.isUsable ) {
            return Promise.resolve( { installComplete: false, repairReport: repairReport } );
        }

        let defaultOverlayIds = {
            detrimentalOverlayId: quickShare.model.detrimentalOverlayId,
            beneficialOverlayId: quickShare.model.beneficialOverlayId,
            textOverlayId: quickShare.model.textOverlayId,
        };

        let p = new Promise( async ( resolve, reject ) => {
            
            this.installPackagedOverlays( quickShare.quickShareId, quickShare.model?.overlays ?? [], defaultOverlayIds, quickShare.model.primaryDisplaySize, event, overlayMap => {

                let quickShareVersion = this.#data.installedQuickShares.find( f => f.quickShareId === quickShare.quickShareId );
    
                if ( quickShareVersion == null ) {
                    quickShareVersion = new QuickShareVersion();
                    quickShareVersion.quickShareId = quickShare.quickShareId;
    
                    // Add it to the store
                    this.#data.installedQuickShares.push( quickShareVersion );
                }
    
                quickShareVersion.versionId = quickShare.versionId;
                quickShareVersion.timestamp = quickShare.timestamp;
                quickShareVersion.author = quickShare.author;
                quickShareVersion.authorDiscord = quickShare.authorDiscord;
    
                // First, update the overlay Ids to match their cooresponding values on
                // the client.
                quickShare.model?.triggers?.forEach( trigger => {
                    trigger.actions?.forEach( action => {

                        const endedTextOverlayId = overlayMap[ action.endedTextOverlayId ] ?? _userPreferences.alertOverlayId;
                        const endingSoonTextOverlayId = overlayMap[ action.endingSoonTextOverlayId ] ?? _userPreferences.alertOverlayId;
    
                        if ( action.actionType === ActionTypes.DisplayText ) {
                            action.overlayId = overlayMap[ action.overlayId ] ?? _userPreferences.alertOverlayId;
                        } else {
                            action.overlayId = overlayMap[ action.overlayId ];
                        }

                        action.endedTextOverlayId = endedTextOverlayId;
                        action.endingSoonTextOverlayId = endingSoonTextOverlayId;
    
                    } );
                } );
    
                // Next, create the required folders, creating a folder map that maps 
                // folder ids to existing folders. If a folder does not exist,  it is 
                // created  using  the  folder  id  in  the trigger   package  folder.
                let folderMap = this.installPackageFolders( quickShare.model?.folders );
                const vacatedFolderIds = new Set();
                quickShare.model?.triggers?.forEach( trigger => vacatedFolderIds.add( this.installPackageTrigger(
                    quickShare.quickShareId, trigger, folderMap, shareLimits.maxIconLength
                ) ) );
                this.removeEmptyFolders( vacatedFolderIds );
    
                // Save changes to the data.
                this.processPredefinedTriggers();
                this.storeDataFile( this.#data );
    
                resolve( { installComplete: true, repairReport: repairReport } );
            }, shareLimits );

        } );

        return p;
    }










    /**
     * Returns the ids of all audio files the given triggers use.
     *
     * @param {Trigger[]} triggers The triggers to read.
     * @returns {string[]}
     */
    #getAudioFileIds( triggers ) {
        const fileIds = [];

        triggers?.forEach( trigger => {
            trigger.actions?.forEach( action => {
                [ action.audioFileId, action.endedPlayAudioFileId, action.endingPlayAudioFileId ].forEach( fileId => {
                    if ( fileId && fileIds.indexOf( fileId ) === -1 ) {
                        fileIds.push( fileId );
                    }
                } );
            } );
        } );

        return fileIds;
    }










    /**
     * Returns true if any trigger uses the given audio file.
     *
     * @param {string} fileId The id of the audio file.
     * @returns {boolean}
     */
    #isAudioFileUsed( fileId ) {
        return _.some( this.#data.triggers, trigger => {
            return _.some( trigger.actions, action => {
                return action.audioFileId === fileId || action.endedPlayAudioFileId === fileId || action.endingPlayAudioFileId === fileId;
            } );
        } );
    }










    /**
     * Removes the specified trigger package and uninstalls all related 
     * triggers.
     * 
     * @param {string} packageId The id of  the package to remove.
     */
    uninstallTriggerPkg( packageId ) {
        
        if ( this.#data.triggers === null || this.#data.triggers === undefined ) {
            throw 'Trigger database not loaded!';
        }

        let packageTriggers = _.remove( this.#data.triggers, f => f.packageId === packageId );
        let packageFolders = packageTriggers.map( f => f.folderId );
        const packageFiles = this.#getAudioFileIds( packageTriggers );

        // If the audio files from this package are not referenced by any other 
        // triggers, then we need to remove these files from the system.  This 
        // algorithm must be executed after the removal of the package triggers.
        const filesForRemoval = _.remove( packageFiles, fileId => !this.#isAudioFileUsed( fileId ) );
        
        filesForRemoval?.forEach( fileId => _fileStore.deletePackageFile( fileId ) );

        // Remove any empty folders that were imported with the package.
        this.removeEmptyFolders( packageFolders );

        _.remove( this.#data.installedPackages, f => f.packageId === packageId );

        // Remove all package overlay ids from the package overlay map.  This 
        // will allow the user to uninstall and reassign/create new overlays 
        // for the same package.
        let packageOverlayIds = this.#data.packageOverlays[ packageId ];
        if ( packageOverlayIds ) {
            packageOverlayIds.forEach( pkgOverlayId => {
                this.#data.packageOverlayMap[ pkgOverlayId ] = null;
            } );
        }

        // Save changes to the data.
        this.processPredefinedTriggers();
        this.storeDataFile( this.#data );
    }










    /**
     * Removes each of the given folders that holds no triggers and no child 
     * folders. Passes repeat until one removes nothing, so the result does not 
     * depend on the order of the ids (a parent listed before its child is 
     * removed once the child is gone).
     * 
     * @param {Iterable<string | null>} folderIds The candidate folder ids; nulls are skipped.
     */
    removeEmptyFolders( folderIds ) {
        const remaining = new Set( Array.from( folderIds ).filter( folderId => folderId !== null && folderId !== undefined ) );
        let removedAny = true;

        while ( removedAny ) {
            removedAny = false;
            for ( const folderId of remaining ) {
                const holdsTriggers = this.#data.triggers.some( trigger => trigger.folderId === folderId );
                if ( !holdsTriggers && this.removeFolder( this.#data.folders, folderId ) ) {
                    remaining.delete( folderId );
                    removedAny = true;
                }
            }
        }
    }










    /**
     * Removes the specified folder from the store, at any depth. Only a folder
     * with no child folders is removed, because the uninstall check only looks
     * at the folder's own triggers, not at its subfolders.
     *
     * @param {TriggerFolder[]} folders The list of folders to search.
     * @param {string} folderId The id of the folder to remove.
     * @returns {boolean} True when the folder was found and removed.
     */
    removeFolder( folders, folderId ) {
        // _.remove returns an array, so check its length: the old truthiness
        // check never searched below the root.
        const removed = _.remove( folders, f => f.folderId === folderId && !( f.children?.length > 0 ) );
        if ( removed.length > 0 ) {
            return true;
        }
        return ( folders ?? [] ).some( f => this.removeFolder( f.children, folderId ) );
    }










    /**
     * Installs the given package trigger.  This method does not save changes 
     * to the data store.
     * 
     * @param {string} packageId The id of the package.
     * @param {PackageTrigger} packageTrigger The package trigger to install.
     * @param {Record<string, string>} folderMap The folder id map.
     * @param {number} [maxIconLength] The largest accepted icon, the server cap when left out.
     * @returns {string | null} The id of a stray root folder the trigger was 
     * moved out of, so the caller can remove it once it is empty; otherwise null.
     */
    installPackageTrigger( packageId, packageTrigger, folderMap, maxIconLength = serverShareLimits.maxIconLength ) {
        /** @type {Trigger} */
        let trigger;

        let i = this.#data.triggers.findIndex( f => f.triggerId === packageTrigger.triggerId );

        /** @type {Record<string, import("electron").Rectangle>} */
        let listPositions = {};
        let vacatedFolderId = null;

        if ( i > -1 ) {
            trigger = this.#data.triggers.find( f => f.triggerId === packageTrigger.triggerId );

            // If we're updating an existing trigger, we need to keep the
            // positions of any list actions.
            let lists = trigger.actions.filter( f => f.actionType === ActionTypes.List );
            lists.forEach( list => {
                listPositions[ list.actionId ] = list.staticPosition;
            } );

            // Move the trigger to the package's folder when its folder is gone,
            // or when it still sits in a root folder carrying the package's own
            // id (a stray copy from an older install). A trigger the user moved
            // elsewhere, or a folder the user nested, stays where they put it.
            const mappedFolderId = folderMap[ packageTrigger.folderId ];
            const folderIsMissing = !this.folderExists( trigger.folderId, this.#data.folders );
            const inStrayPackageFolder = trigger.folderId === packageTrigger.folderId
                && this.#data.folders.some( folder => folder.folderId === trigger.folderId );
            if ( mappedFolderId !== undefined && mappedFolderId !== trigger.folderId && ( folderIsMissing || inStrayPackageFolder ) ) {
                vacatedFolderId = inStrayPackageFolder ? trigger.folderId : null;
                trigger.folderId = mappedFolderId;
            }

        } else {
            trigger = new Trigger();
            trigger.triggerId = packageTrigger.triggerId;
            trigger.folderId = folderMap[ packageTrigger.folderId ] ?? ( this.folderExists( packageTrigger.folderId, this.#data.folders ) ? packageTrigger.folderId : undefined );
            trigger.packageId = packageId;
            trigger.enabled = true;

            // Add it to the store.
            this.#data.triggers.push( trigger );

            // Execute any callback functions for the on created event.
            onCreatedHandlers.forEach( fn => fn( trigger ) );

        }

        sanitizeTriggerIcons( packageTrigger, maxIconLength );

        trigger.name = packageTrigger.name;
        trigger.capturePhrases = packageTrigger.capturePhrases;
        trigger.comments = packageTrigger.comments;
        trigger.actions = packageTrigger.actions;
        trigger.captureMethod = packageTrigger.captureMethod;
        trigger.conditions = packageTrigger.conditions;
        trigger.classLevels = packageTrigger.classLevels;
        trigger.useCooldown = packageTrigger.useCooldown;
        trigger.cooldownDuration = packageTrigger.cooldownDuration;
        trigger.hotkeys = packageTrigger.hotkeys;

        // Any list actions should default their position on the screen. If the
        // list action already exists, then we should keep the position.
        trigger.actions.forEach( action => {
            if ( action.actionType === ActionTypes.List ) {
                action.staticPosition = listPositions[ action.actionId ] ?? null;
            }
        } );

        return vacatedFolderId;
    }









    
    /**
     * Returns true if the given folder exists in the list of folders.  This method searches recursively.
     * 
     * @param {string} folderId The id of the folder.
     * @param {TriggerFolder[]} folders The list of folders to search.
     */
    folderExists( folderId, folders ) {
        return _.some( folders, f => f.folderId === folderId ) || _.some( folders, f => this.folderExists( folderId, f.children ) );
    }









    
    /**
     * Installs the given folders and any child folders.
     * 
     * @returns {Record<string, string>} Retuns a map of folder ids.  If new folders were created, the 
     * map will contain the new folder id.  If an existing folder was found, 
     * the map will map the package folder id to the existing folder id.
     * 
     * @param {PackageFolder[]} packageFolders The folders to install.
     */
    installPackageFolders( packageFolders ) {
        let folders = this.getFolders();
        /** @type {Record<string, string>} */
        const folderMap = Object.create( null );

        removeDuplicatePackageFolders( packageFolders ).forEach( pkgFolder => {
            
            // If there exists a folder with the name, then map the package 
            // folder id to the existing folder id.
            let i = folders.findIndex( f => f.name === pkgFolder.name );
            /** @type {TriggerFolder} */
            let folder;

            if ( i > -1 ) {
                
                folderMap[ pkgFolder.folderId ] = folders[ i ].folderId;
                folder = folders[ i ];

            } else {

                folderMap[ pkgFolder.folderId ] = pkgFolder.folderId;
                
                folder = new TriggerFolder();
                folder.folderId = pkgFolder.folderId;
                folder.name = pkgFolder.name;
                folder.active = true;
                folder.expanded = false;
                folder.children = [];
    
                folders.push( folder );

            }

            pkgFolder.children?.forEach( pkgChild => {
                this.installPackageFolder( folder, pkgChild, folderMap );
            } );

        } );

        this.updateFolders( folders );

        return folderMap;
    }










    /**
     * Installs the given folder and any child folder.
     * 
     * @param {TriggerFolder} parentFolder The folder to install.
     * @param {PackageFolder} packageFolder The folder to install.
     * @param {Record<string, string>} folderMap The folder id map.
     */
    installPackageFolder( parentFolder, packageFolder, folderMap ) {
        
        parentFolder.children == null ? [] : parentFolder.children;
        
        // If there exists a folder with the name, then map the package folder 
        // id to the existing folder id.
        let i = parentFolder.children.findIndex( f => f.name === packageFolder.name );
        /** @type {TriggerFolder} */
        let folder;
        
        if ( i > -1 ) {
                
            folderMap[ packageFolder.folderId ] = parentFolder.children[ i ].folderId;
            folder = parentFolder.children[ i ];

        } else {

            let folderId = nanoid();

            folderMap[ packageFolder.folderId ] = folderId;
            
            folder = new TriggerFolder();

            folder.folderId = folderId;
            folder.name = packageFolder.name;
            folder.active = true;
            folder.expanded = false;
            folder.children = [];

            parentFolder.children.push( folder );

        }
        
        packageFolder.children?.forEach( pkgChild => {
            this.installPackageFolder( folder, pkgChild, folderMap );
        } );

    }










    /**
     * Returns the list of installed trigger packages.
     * 
     * @returns {TriggerPackageVersion[]}
     */
    getInstalledPackages() {
        return this.#data.installedPackages;
    }









    
    /**
     * Returns a list of installed quick shares.
     * 
     * @returns {QuickShareVersion[]}
     */
    getInstalledQuickShares() {
        return this.#data.installedQuickShares;
    }










    /**
     * Removes the mapping to the specified overlay.
     * 
     * @param {string} overlayId The overlay id.
     */
    removeOverlayMapping( overlayId ) {
        for ( let key in this.#data.packageOverlayMap ) {
            // Right after an install the map has no prototype, so it has no hasOwnProperty method.
            if ( Object.hasOwn( this.#data.packageOverlayMap, key ) && this.#data.packageOverlayMap[ key ] === overlayId ) {
                this.#data.packageOverlayMap[ key ] = null;
            }
        }

        this.storeDataFile( this.#data );
    }










    /**
     * Returns the full folder path and name of the specified trigger.
     * 
     * @param {string} triggerId The trigger id.
     */
    getTriggerFullName( triggerId ) {
        // let trigger = this.getTrigger( triggerId );
        let trigger = this.find( triggerId );
        return trigger ? this.getFolderFullName( trigger.folderId, this.getFolders() ) + trigger.name : '';
    }










    /**
     * Recursive function that returns the full folder path of the specified
     * folder id.
     * 
     * @param {string} folderId The folder id.
     * @param {TriggerFolder[]} folders The list of folders to search.
     * @returns {string} Returns the folder path, or an empty string when the folder is not found.
     */
    getFolderFullName( folderId, folders ) {
        for ( let i = 0; i < folders?.length; i++ ) {

            if ( folders[ i ].folderId === folderId ) {
                return `${folders[ i ].name} / `;
            } else {
                let fullFolderIds = this._recGetFolderIds( folderId, folders[ i ].children );
                if ( fullFolderIds ) {
                    let path = `${folders[ i ].name} / `;
                    let _fs = folders[ i ].children;
                    fullFolderIds.forEach( fid => {
                        let f = _fs.find( f => f.folderId === fid );
                        path += f.name + ' / ';
                        _fs = f.children;
                    } );
                    return path;
                }
            }
        }

        // A trigger can point at a folder that no longer exists. An empty prefix stops the
        // name from becoming the text "undefined" followed by the trigger name.
        return '';
    }










    /**
     * Returns an array of folder ids that lead to the specified folder id.
     * 
     * @param {string} folderId The target folder id.
     * @param {TriggerFolder[]} folders The folder heirarchy to search.
     */
    _recGetFolderIds( folderId, folders ) {
        for ( let i = 0; i < folders?.length; i++ ) {
            if ( folders[ i ].folderId === folderId ) {
                return [ folders[ i ].folderId ];
            } else {
                let fullFolderIds = this._recGetFolderIds( folderId, folders[ i ].children );
                if ( fullFolderIds ) {
                    return [ folders[ i ].folderId, ...fullFolderIds ];
                }
            }
        }
    }

}

module.exports = TriggerDatabaseStore;
