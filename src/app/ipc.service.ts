import { Injectable, NgZone } from '@angular/core';
import * as Electron from 'electron';
import { UpdateInfo } from 'electron-updater';
import { Observable, Observer, ReplaySubject, Subject } from 'rxjs';
import { map, catchError, timeout } from 'rxjs/operators';
import { DataTickModel, DkpEntryModel, TriggerModel, OverlayWindowModel, ActionTypes, FocusEffectSettings, CharacterModel, BasicError, TriggerFolder, FileModel, Tag, AuthorModel, PackageFileModel, TriggerPackageMetaModel, TriggerPackageVersion, FctStylesModel, OverlayBoundsChangedEventArgs, DialogEventArgs, QuickShareMetaModel, LogFileLocation, IpcMessage, DeathRecapPreferences, QuickShareAuthorListTypes, Progress, QuitFailureData, DuplicateTriggerAction, ScrapedSpell, ScrapedClickEffect, TriggerParseHistoryModel, SimulationProgress, FctCombatGroup, CombatTypes, StylePropertiesModel, CombatAnimations, TriggersProfileModel, ConsoleMessageModel, LogTypes, ServerCombatModel, ProgressModel, ServerConsoleMessage, ChatRoomLinkReceivedEventArgs, RenderTokenModel, TokenChangeModel, ShareInstallReport, ShareInstallResult, SanitizedQuickShare, PushRecapPreferences, ShareFilePayload, ShareFileReadResult, ShareFileSaveResult, PushRecapSummary, PushScanProgress, PushScanStatus, PushTabView, PushScanPickedFile } from './core.model';
import { GinaConfiguration, GinaTriggerGroups } from './gina.model';
import { ColorUtility } from './utilities';
import { nagId } from './core/nag-id.util';
import { DialogService } from './dialogs/dialog.service';
import { ElectronBridge } from './core/electron-bridge';
import { MatSnackBar } from '@angular/material/snack-bar';

export class ConsoleData {

    successful: TriggerParseHistoryModel[];
    failed: TriggerParseHistoryModel[];
    consoleMessages: ConsoleMessageModel[];
    consoleProgress: ProgressModel[];

}

export class HandshakePayloadModel {

    public version: string;
    public peerId: string;
    public characterName: string;
    public serverName: string;

}

export class GoodbyePayloadModel {

    public version: string;
    public peerId: string;

}

export class ServerEventModel {

    public type: 'handshake' | 'disconnect' | 'character';
    public payload: undefined | HandshakePayloadModel | GoodbyePayloadModel;

}

@Injectable( { providedIn: 'root' })
export class IpcService {

    private _successfulParses: TriggerParseHistoryModel[] = [];
    private _failedParses: TriggerParseHistoryModel[] = [];
    private _consoleMessages: ConsoleMessageModel[] = [];
    private _consoleProgress: ProgressModel[] = [];
    private _serverLogData: ServerConsoleMessage[] = [];
    
    private _tickObservers: Observer<DataTickModel>[] = [];
    private _transmitObservers: Observer<DkpEntryModel[]>[] = [];
    private _logFileChangeObservers: Observer<string>[] = [];
    private _dkpAddedObservers: Observer<DkpEntryModel>[] = [];
    private _dkpRemovedObservers: Observer<string>[] = [];
    private _consoleLogRequestObservers: Observer<any>[] = [];
    private _logActivatedObservers: Observer<any>[] = [];
    private _logDeactivatedObservers: Observer<any>[] = [];
    private _updateAvailableObservers: Observer<UpdateInfo>[] = [];
    private _overlayBoundsChangedObservers: Observer<OverlayBoundsChangedEventArgs>[] = [];
    private _overlayBoundsMovingObservers: Observer<OverlayBoundsChangedEventArgs>[] = [];
    private _warningDialogObservers: Observer<DialogEventArgs>[] = [];
    private _warningResolvedObservers: Observer<DialogEventArgs>[] = [];
    private _onReceivedQuickShare: Observer<string>[] = [];
    private _onReceivedQuickSharePackage: Observer<string>[] = [];
    private _onShareFilePathReceived: Observer<string>[] = [];
    private _onOrphanedTriggerWarning: Observer<boolean>[] = [];
    private _onMissingPackageOverlay: Observer<OverlayWindowModel>[] = [];
    /** Tells a running install that the user answered the overlay choice. True means cancelled. */
    private readonly overlayChoiceFinished: Subject<boolean> = new Subject<boolean>();
    /** How long the main process may stay silent before an install or a removal fails. */
    private readonly packageReplyTimeoutMilliseconds: number = 120000;
    private _onQuitFalure: Observer<QuitFailureData>[] = [];
    private _onBackupProgress: Observer<Progress>[] = [];
    private _simProgress: Record<string, Observer<SimulationProgress>[]> = {};
    private _successfulParseHistoryObservers: Observer<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }>[] = [];
    private _consoleSuccessObservers: Observer<ConsoleMessageModel>[] = [];
    private _consoleErrorObservers: Observer<ConsoleMessageModel>[] = [];
    private _consoleProgressObservers: Observer<ProgressModel>[] = [];
    private _onCombatGroupMigrationRequestObservers: Observer<boolean>[] = [];
    private _settingsObservableCache: Record<string, Observable<any>> = {};
    private _settingsCacheObservers: Record<string, Observer<any>[]> = {};
    private _settingsWatchSubjects: Record<string, ReplaySubject<any>> = {};
    private _onChatRoomDisconnected: Observer<string>[] = [];
    private _onChatRoomConnected: Observer<string>[] = [];
    private _onChatRoomServerLog: Observer<ServerConsoleMessage>[] = [];
    private _onServerEvent: Observer<ServerEventModel>[] = [];
    private _onCombatCharacterChanged: Observer<string>[] = [];
    private _onReceivedChatRoomLink: Observer<ChatRoomLinkReceivedEventArgs>[] = [];
    private _tokenChangeObservers: Record<string, Observer<TokenChangeModel>[]> = {};

    public onCombatGroupsInitialized: Subject<void> = new Subject<void>();
    private _pushRecapsChanged: Subject<void> = new Subject<void>();
    private _pushRecapReplies: Map<number, ( data: any ) => void> = new Map<number, ( data: any ) => void>();
    private _pushRecapRequestId: number = 0;
    private _pushScanReplies: Map<number, ( data: any ) => void> = new Map<number, ( data: any ) => void>();
    private _pushScanRequestId: number = 0;
    private _pushScanProgress: Subject<PushScanProgress> = new Subject<PushScanProgress>();
    private _pushScanDone: Subject<PushScanStatus> = new Subject<PushScanStatus>();
    private _pushRecapPreferencesChanged: Subject<PushRecapPreferences> = new Subject<PushRecapPreferences>();
    private _maximizedChanged: Subject<boolean> = new Subject<boolean>();

    /**
     * The only route to the Electron preload object, keeping the dependency in one place.
     */
    private readonly bridge: ElectronBridge = new ElectronBridge();

    private _ginaConfigCache: GinaConfiguration = null;

    private _timeoutIds: Record<string, number> = {};
    private _pendingSettings: Record<string, { value: any, onExecuted: () => void }> = {};

    constructor(
        private readonly ngZone: NgZone,
        private readonly dialogService: DialogService,
        private readonly snackBar: MatSnackBar,
    ) {
        window.addEventListener( 'beforeunload', () => this.flushPendingSettings() );

        if ( this.bridge.isAvailable ) {
            try {

                this.bridge.ipc.on( 'push-recaps:changed', () => {
                    ngZone.run( () => this._pushRecapsChanged.next() );
                } );

                this.bridge.ipc.on( 'push-recaps:reply', ( event: any, reply: { requestId: number, data: any } ) => {
                    ngZone.run( () => this._pushRecapReplies.get( reply?.requestId )?.( reply.data ) );
                } );

                this.bridge.ipc.on( 'push-scan:reply', ( event: any, reply: { requestId: number, data: any } ) => {
                    ngZone.run( () => this._pushScanReplies.get( reply?.requestId )?.( reply.data ) );
                } );

                this.bridge.ipc.on( 'push-scan:progress', ( event: any, data: PushScanProgress ) => {
                    ngZone.run( () => this._pushScanProgress.next( data ) );
                } );

                this.bridge.ipc.on( 'push-scan:done', ( event: any, data: PushScanStatus ) => {
                    ngZone.run( () => this._pushScanDone.next( data ) );
                } );

                this.bridge.ipc.on( 'settings:changed:pushRecap', ( event: any, data: PushRecapPreferences ) => {
                    ngZone.run( () => this._pushRecapPreferencesChanged.next( data ) );
                } );

                this.bridge.ipc.on( 'app:maximize:changed', ( event: any, isMaximized: boolean ) => {
                    ngZone.run( () => this._maximizedChanged.next( isMaximized ) );
                } );

                this.bridge.ipc.on( 'ask_combat_group_migration', ( event: any, data: boolean ) => {
                    ngZone.run( () => {
                        this._onCombatGroupMigrationRequestObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'archive:progress', ( event: any, data: Progress ) => {
                    ngZone.run( () => {
                        this._onBackupProgress?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'app:quit:failure', ( event: any, data: QuitFailureData ) => {
                    ngZone.run( () => {
                        this._onQuitFalure?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'chat-room:disconnected', ( event: any, data: string ) => {
                    ngZone.run( () => {
                        this._onChatRoomDisconnected?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'chat-room:connected', ( event: any, data: string ) => {
                    ngZone.run( () => {
                        this._onChatRoomConnected?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'chat-room:server-log', ( event: any, data: { message: string, color: string } ) => {
                    ngZone.run( () => {
                        this._onChatRoomServerLog?.forEach( f => {
                            let m = new ServerConsoleMessage();
                            m.message = data.message;
                            m.timestamp = new Date();
                            
                            if ( data.color ) {
                                m.cssClass = `color-${data.color}`;
                            }

                            f.next( m );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'chat-room:server-event', ( event: any, data: ServerEventModel ) => {
                    ngZone.run( () => {
                        this._onServerEvent?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'combat:character:changed', ( event: any, data: string ) => {
                    ngZone.run( () => {
                        this._onCombatCharacterChanged?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'chat-room:link-received', ( event: any, data: ChatRoomLinkReceivedEventArgs ) => {
                    ngZone.run( () => {
                        this._onReceivedChatRoomLink?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'color:darken', ( event: any, data: { overlayId: string, color: string } ) => {
                    data.color = ColorUtility.FromHex( data.color ).darken( 0.93 ).toString( 0.75 );
                    this.bridge.ipc.send( `color:darken`, data );
                } );

                this.bridge.ipc.on( 'pkg:missing-overlay', ( event: any, data: OverlayWindowModel ) => {
                    ngZone.run( () => {
                        this._onMissingPackageOverlay?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'orphaned_trigger_warning', ( event: any, data: boolean ) => {
                    ngZone.run( () => {
                        this._onOrphanedTriggerWarning?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'quickshare_captured', ( event: any, quickShareId: string ) => {
                    ngZone.run( () => {
                        this._onReceivedQuickShare?.forEach( f => {
                            f.next( quickShareId );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'fileshare:open-path', ( event: any, filePath: string ) => {
                    ngZone.run( () => {
                        this._onShareFilePathReceived?.forEach( f => {
                            f.next( filePath );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'quicksharePackage_captured', ( event: any, packageId: string ) => {
                    ngZone.run( () => {
                        this._onReceivedQuickSharePackage?.forEach( f => {
                            f.next( packageId );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'update_downloaded', ( event: any, data: UpdateInfo ) => {
                    ngZone.run( () => {
                        this._updateAvailableObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'overlay:event:bounds-changed', ( event: any, data: OverlayBoundsChangedEventArgs ) => {
                    ngZone.run( () => {
                        this._overlayBoundsChangedObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'overlay:event:bounds-moving', ( event: any, data: OverlayBoundsChangedEventArgs ) => {
                    ngZone.run( () => {
                        this._overlayBoundsMovingObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'dialog:warning', ( event: any, data: DialogEventArgs ) => {
                    ngZone.run( () => {
                        this._warningDialogObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'dialog:warning:resolved', ( event: any, data: DialogEventArgs ) => {
                    ngZone.run( () => {
                        this._warningResolvedObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'tick', ( event: any, data: DataTickModel ) => {
                    ngZone.run( () => {
                        this._tickObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );
                
                this.bridge.ipc.on( 'dkp:event:transmit', ( event: any, data: DkpEntryModel[] ) => {
                    ngZone.run( () => {
                        this._transmitObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'log:changed', ( event: any, data: string ) => {
                    ngZone.run( () => {
                        this._logFileChangeObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'dkp:add', ( event: any, data: DkpEntryModel ) => {
                    ngZone.run( () => {
                        this._dkpAddedObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'dkp:event:removed', ( event: any, data: any ) => {
                    ngZone.run( () => {
                        this._dkpRemovedObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'console:log', ( event: any, data: any ) => {
                    console.log( data );
                } );

                this.bridge.ipc.on( 'log:character:activated', ( event: any, data: any ) => {
                    ngZone.run( () => {
                        this._logActivatedObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'log:character:deactivated', ( event: any, data: any ) => {
                    ngZone.run( () => {
                        this._logDeactivatedObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'trigger:batch:parse-history', ( event: any, data: { successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] } ) => {
                    ngZone.run( () => {

                        data.successful = data.successful.map( x => {
                            let m = Object.assign( new TriggerParseHistoryModel(), x );
                            m.timestamp = new Date( x.timestamp );
                            m.logId = nagId();
                            // this._successfulParses.push( m );
                            return m;
                        } );
                        data.exceptions = data.exceptions.map( x => {
                            let m = Object.assign( new TriggerParseHistoryModel(), x );
                            m.timestamp = new Date( x.timestamp );
                            m.logId = nagId();
                            // this._failedParses.push( m );
                            return m;
                        } );

                        this._successfulParseHistoryObservers?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'console:success', ( event: any, data: ConsoleMessageModel ) => {
                    ngZone.run( () => {
                        this._consoleSuccessObservers?.forEach( f => {
                            let m = Object.assign( new ConsoleMessageModel(), data );
                            m.logType = LogTypes.success;
                            m.logId = nagId();
                            f.next( m );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'console:error', ( event: any, data: ConsoleMessageModel ) => {
                    ngZone.run( () => {
                        this._consoleErrorObservers?.forEach( f => {
                            let m = Object.assign( new ConsoleMessageModel(), data );
                            m.logType = LogTypes.error;
                            m.logId = nagId();
                            f.next( m );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'console:progress-event', ( event: any, data: ProgressModel ) => {
                    ngZone.run( () => {
                        this._consoleProgressObservers?.forEach( f => {
                            let m = Object.assign( new ProgressModel(), data );
                            m.logType = LogTypes.info;
                            f.next( m );
                        } );
                    } );
                } );

                this.bridge.ipc.on( 'renderer:token:move', ( event: any, data: TokenChangeModel ) => {
                    ngZone.run( () => {
                        this._tokenChangeObservers[ data.actionId ]?.forEach( f => {
                            f.next( data );
                        } );
                    } );
                } );

                this.onConsoleSuccess().subscribe( log => {
                    this._consoleMessages.push( log );
                } );

                this.onConsoleError().subscribe( log => {
                    this._consoleMessages.push( log );

                    if ( log.present === true && log.message ) {
                        this.dialogService.showErrorDialog( log.label ?? 'Error', log.message );
                    }
                } );

                this.onConsoleProgress().subscribe( log => {
                    let i = this._consoleProgress.findIndex( x => x.logId === log.logId );
                    if ( i === -1 ) {
                        this._consoleProgress.push( log );
                    } else {
                        this._consoleProgress[ i ].label = log.label;
                        this._consoleProgress[ i ].progress = log.progress;
                        this._consoleProgress[ i ].message = log.message;
                    }
                } );

                this.onBatchParseHistory().subscribe( history => {
                    this._successfulParses.push( ...history.successful );
                    this._failedParses.push( ...history.exceptions );
                } );

                this.onChatRoomServerLog().subscribe( log => this._serverLogData.push( log ) );

            } catch ( e ) {
                throw e;
            }
        } else {
            console.warn( 'App not running inside Electron!' );
        }
    }

    /**
     * Returns an observable that will emit when the main process requests a 
     * combat group migration.  The value will be true if the user has existing 
     * fct styles that can be migrated.
     */
    public onAskCombatGroupMigration(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            this._onCombatGroupMigrationRequestObservers.push( observer );
        } );

        return obs;
    }

    /**
     * Returns the list of successful parses.
     */
    public onBatchParseHistory(): Observable<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }> {
        let obs: Observable<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }> = new Observable<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }>( ( observer: Observer<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }> ) => {
            this._successfulParseHistoryObservers.push( observer );
        } );

        return obs;
    }

    public onConsoleSuccess(): Observable<ConsoleMessageModel> {
        let obs: Observable<ConsoleMessageModel> = new Observable<ConsoleMessageModel>( ( observer: Observer<ConsoleMessageModel> ) => {
            this._consoleSuccessObservers.push( observer );
        } );

        return obs;
    }

    public onConsoleError(): Observable<ConsoleMessageModel> {
        let obs: Observable<ConsoleMessageModel> = new Observable<ConsoleMessageModel>( ( observer: Observer<ConsoleMessageModel> ) => {
            this._consoleErrorObservers.push( observer );
        } );

        return obs;
    }

    public onConsoleProgress(): Observable<ProgressModel> {
        let obs: Observable<ProgressModel> = new Observable<ProgressModel>( ( observer: Observer<ProgressModel> ) => {
            this._consoleProgressObservers.push( observer );
        } );

        return obs;
    }

    /**
     * Returns a backup progress when backup emits a progress update.
     */
    public onBackupProgress(): Observable<Progress> {
        let obs: Observable<Progress> = new Observable<Progress>( ( observer: Observer<Progress> ) => {
            this._onBackupProgress.push( observer );
        } );

        return obs;
    }

    /**
     * Retruns a quit failure model when the user attempts to close nag and nag wants to warn the user of possible corruption.
     */
    public onQuitFalure(): Observable<QuitFailureData> {
        let obs: Observable<QuitFailureData> = new Observable<QuitFailureData>( ( observer: Observer<QuitFailureData> ) => {
            this._onQuitFalure.push( observer );
        } );

        return obs;
    }

    public onChatRoomDisconnected(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._onChatRoomDisconnected.push( observer );
        } );

        return obs;
    }

    public onChatRoomConnected(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._onChatRoomConnected.push( observer );
        } );

        return obs;
    }

    public onChatRoomServerLog(): Observable<ServerConsoleMessage> {
        let obs: Observable<ServerConsoleMessage> = new Observable<ServerConsoleMessage>( ( observer: Observer<ServerConsoleMessage> ) => {
            this._onChatRoomServerLog.push( observer );
        } );

        return obs;
    }

    public onServerEvent(): Observable<ServerEventModel> {
        let obs: Observable<ServerEventModel> = new Observable<ServerEventModel>( ( observer: Observer<ServerEventModel> ) => {
            this._onServerEvent.push( observer );
        } );

        return obs;
    }

    public onCombatCharacterChanged(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._onCombatCharacterChanged.push( observer );
        } );

        return obs;
    }

    public onReceivedChatRoomLink(): Observable<ChatRoomLinkReceivedEventArgs> {
        let obs: Observable<ChatRoomLinkReceivedEventArgs> = new Observable<ChatRoomLinkReceivedEventArgs>( ( observer: Observer<ChatRoomLinkReceivedEventArgs> ) => {
            this._onReceivedChatRoomLink.push( observer );
        } );

        return obs;
    }










    /**
     * Reports where an overlay's box is while it is being dragged or resized, before the final
     * bounds are known. Nothing is saved.
     *
     * @returns A stream of the box position; unsubscribe to stop it.
     */
    public overlayBoundsMoving(): Observable<OverlayBoundsChangedEventArgs> {
        return new Observable<OverlayBoundsChangedEventArgs>( ( observer: Observer<OverlayBoundsChangedEventArgs> ) => {
            this._overlayBoundsMovingObservers.push( observer );
            return () => {
                const index = this._overlayBoundsMovingObservers.indexOf( observer );
                if ( index > -1 ) {
                    this._overlayBoundsMovingObservers.splice( index, 1 );
                }
            };
        } );
    }










    /**
     * Emits when an installing package references an overlay the user does not have.
     * The observer is removed on unsubscribe because components that subscribe are recreated
     * for every package view, and a leftover observer would open one extra mapping dialog each.
     *
     * @returns An observable of the missing overlay.
     */
    public missingPackageOverlayFound(): Observable<OverlayWindowModel> {
        let obs: Observable<OverlayWindowModel> = new Observable<OverlayWindowModel>( ( observer: Observer<OverlayWindowModel> ) => {
            this._onMissingPackageOverlay.push( observer );

            return () => {
                const observerIndex = this._onMissingPackageOverlay.indexOf( observer );
                if ( observerIndex > -1 ) {
                    this._onMissingPackageOverlay.splice( observerIndex, 1 );
                }
            };
        } );

        return obs;
    }

    public packageOverlayMapped( packageOverlayId: string, mappedOverlayId: string ): void {
        this.bridge.ipc.send( `trigger:missing-overlay:${packageOverlayId}`, mappedOverlayId );
        this.overlayChoiceFinished.next( false );
    }










    /**
     * Tells the main process that the user cancelled the overlay choice, so it stops the install
     * and answers. Without this message the install waits for the choice forever.
     *
     * @param packageOverlayId The id of the overlay the user did not choose.
     */
    public packageOverlayCancelled( packageOverlayId: string ): void {
        this.overlayChoiceFinished.next( true );
        this.bridge.ipc.send( `trigger:missing-overlay-cancel:${packageOverlayId}`, null );
    }

    public orphanedTriggersFound(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            this._onOrphanedTriggerWarning.push( observer );
        } );

        return obs;
    }

    public quickShareCaptured(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._onReceivedQuickShare.push( observer );
        } );

        return obs;
    }










    /**
     * Emits the path of a share file that Nag was asked to open, from a double click or the
     * command line.
     */
    public shareFilePathReceived(): Observable<string> {
        const obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._onShareFilePathReceived.push( observer );
        } );

        return obs;
    }










    /**
     * Asks the user where to save a .nag file and writes the share to it.
     *
     * @param payload The share payload, in the shape of the receive quick share dialog.
     * @param suggestedName The suggested file name.
     */
    public saveShareFile( payload: ShareFilePayload, suggestedName: string ): Observable<ShareFileSaveResult> {
        const obs: Observable<ShareFileSaveResult> = new Observable<ShareFileSaveResult>( ( observer: Observer<ShareFileSaveResult> ) => {

            this.bridge.ipc.invoke<ShareFileSaveResult>( 'fileshare:save', payload, suggestedName )
                .then( result => {
                    this.ngZone.run( () => {
                        observer.next( result );
                        observer.complete();
                    } );
                } )
                .catch( () => {
                    this.ngZone.run( () => {
                        observer.next( Object.assign( new ShareFileSaveResult(), { ok: false, code: 'writeFailed' } ) );
                        observer.complete();
                    } );
                } );

        } );

        return obs;
    }










    /**
     * Asks the user to pick a share file, then reads and validates it.
     */
    public openShareFile(): Observable<ShareFileReadResult> {
        const obs: Observable<ShareFileReadResult> = new Observable<ShareFileReadResult>( ( observer: Observer<ShareFileReadResult> ) => {

            this.bridge.ipc.invoke<ShareFileReadResult>( 'fileshare:open' )
                .then( result => {
                    this.ngZone.run( () => {
                        observer.next( result );
                        observer.complete();
                    } );
                } )
                .catch( () => {
                    this.ngZone.run( () => {
                        observer.next( Object.assign( new ShareFileReadResult(), { ok: false, code: 'damaged', fileName: '', details: 'The file could not be read.' } ) );
                        observer.complete();
                    } );
                } );

        } );

        return obs;
    }










    /**
     * Reads and validates the share file at the given absolute path.
     *
     * @param filePath The absolute file path.
     */
    public readShareFilePath( filePath: string ): Observable<ShareFileReadResult> {
        const obs: Observable<ShareFileReadResult> = new Observable<ShareFileReadResult>( ( observer: Observer<ShareFileReadResult> ) => {

            this.bridge.ipc.invoke<ShareFileReadResult>( 'fileshare:read-path', filePath )
                .then( result => {
                    this.ngZone.run( () => {
                        observer.next( result );
                        observer.complete();
                    } );
                } )
                .catch( () => {
                    this.ngZone.run( () => {
                        observer.next( Object.assign( new ShareFileReadResult(), { ok: false, code: 'damaged', fileName: '', details: 'The file could not be read.' } ) );
                        observer.complete();
                    } );
                } );

        } );

        return obs;
    }

    public quickSharePackageCaptured(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._onReceivedQuickSharePackage.push( observer );
        } );

        return obs;
    }

    public updateAvailable(): Observable<UpdateInfo> {
        let obs: Observable<UpdateInfo> = new Observable<UpdateInfo>( ( observer: Observer<UpdateInfo> ) => {
            this._updateAvailableObservers.push( observer );
        } );

        return obs;
    }

    public overlayBoundsChanged(): Observable<OverlayBoundsChangedEventArgs> {
        let obs: Observable<OverlayBoundsChangedEventArgs> = new Observable<OverlayBoundsChangedEventArgs>( ( observer: Observer<OverlayBoundsChangedEventArgs> ) => {
            this._overlayBoundsChangedObservers.push( observer );
        } );

        return obs;
    }

    public displayWarningDialog(): Observable<DialogEventArgs> {
        let obs: Observable<DialogEventArgs> = new Observable<DialogEventArgs>( ( observer: Observer<DialogEventArgs> ) => {
            this._warningDialogObservers.push( observer );
        } );

        return obs;
    }

    /**
     * Emits when the condition behind a warning dialog has gone away, e.g.
     * the screens returned to their normal layout, so the dialog can close.
     */
    public warningResolved(): Observable<DialogEventArgs> {
        let obs: Observable<DialogEventArgs> = new Observable<DialogEventArgs>( ( observer: Observer<DialogEventArgs> ) => {
            this._warningResolvedObservers.push( observer );
        } );

        return obs;
    }

    /**
     * Tells the main process the user acknowledged the resolution change, so
     * the current screen layout becomes the new normal.
     */
    public acknowledgeResolutionChange(): void {
        this.bridge.ipc.send( 'renderer:resolution-change-acknowledged' );
    }

    public tickReceived(): Observable<DataTickModel> {
        let obs: Observable<DataTickModel> = new Observable<DataTickModel>( ( observer: Observer<DataTickModel> ) => {
            this._tickObservers.push( observer );
        } );

        return obs;
    }

    public receiveDkpDatabase(): Observable<DkpEntryModel[]> {
        let obs: Observable<DkpEntryModel[]> = new Observable<DkpEntryModel[]>( ( observer: Observer<DkpEntryModel[]> ) => {
            this._transmitObservers.push( observer );
        } );

        return obs;
    }

    public logFileChanged(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._logFileChangeObservers.push( observer );
        } );

        return obs;
    }

    public dkpEntryAdded(): Observable<DkpEntryModel> {
        let obs: Observable<DkpEntryModel> = new Observable<DkpEntryModel>( ( observer: Observer<DkpEntryModel> ) => {
            this._dkpAddedObservers.push( observer );
        } );

        return obs;
    }

    public dkpEntryRemoved(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._dkpRemovedObservers.push( observer );
        } );

        return obs;
    }

    public characterLogActivated(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._logActivatedObservers.push( observer );
        } );

        return obs;
    }

    public characterLogDeactivated(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            this._logDeactivatedObservers.push( observer );
        } );

        return obs;
    }

    public addPetToCombatServer( petName: string, ownerName: string, serverName: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            this.bridge.ipc.once( 'combat-database:add:pet', ( e, success: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( success );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'combat-database:add:pet', { petName: petName, ownerName: ownerName, serverName: serverName } );

        } );

        return obs;
    }

    public getAppVersion(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'app:version', ( e, v ) => {
                this.ngZone.run( () => {
                    observer.next( v.version );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'app:version' );

        } );

        return obs;
    }

    public getAllDisplays(): Observable<Electron.Display[]> {
        let obs: Observable<Electron.Display[]> = new Observable<Electron.Display[]>( ( observer: Observer<Electron.Display[]> ) => {

            this.bridge.ipc.once( 'app:get:all-display', ( e, displays: Electron.Display[] ) => {
                this.ngZone.run( () => {
                    observer.next( displays );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'app:get:all-display' );

        } );

        return obs;
    }

    public getPrimaryDisplay(): Observable<Electron.Display> {
        let obs: Observable<Electron.Display> = new Observable<Electron.Display>( ( observer: Observer<Electron.Display> ) => {
            
            this.bridge.ipc.once( 'app:get:primary-display', ( e, display ) => {
                this.ngZone.run( () => {
                    observer.next( display );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'app:get:primary-display' );

        } );

        return obs;
    }

    public getAppIsDev(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'app:isDev', ( e, isDev ) => {
                this.ngZone.run( () => {
                    observer.next( isDev );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'app:isDev' );

        } );

        return obs;
    }

    public consoleLogRequested(): Observable<any> {
        let obs: Observable<any> = new Observable<any>( ( observer: Observer<any> ) => {
            this._consoleLogRequestObservers.push( observer );
        } );

        return obs;
    }

    public clearLogHistory(): void {
        this.bridge.ipc.send( 'app:clear-log-history', null );
    }










    /**
     * Empties the console lines cached here. The console list is destroyed when hidden and reloads
     * from this cache, so without this the cleared lines come back when it is opened again.
     * Progress bars stay, because they belong to operations that are still running.
     */
    public clearConsoleData(): void {
        this._successfulParses = [];
        this._failedParses = [];
        this._consoleMessages = [];
    }

    public mainWindowLoaded(): void {
        this.bridge.ipc.send( 'app:main-window-loaded', null );
    }

    public quitAndInstallUpdate(): void {
        this.bridge.ipc.send( 'app:restart', null );
    }

    public stopUpdateCheck(): void {
        this.bridge.ipc.send( 'app:stop:update-check', null );
    }

    public logException( ex: any ): void {
        this.bridge.ipc.send( 'app:log:exception', ex );
    }

    public logInfo( info: string ): void {
        this.bridge.ipc.send( 'app:log:info', info );
    }










    /**
     * Adds a success line to the Nag console from the app side, so it shows live like the lines
     * the other windows send. The text is shown by the console as plain text, never as HTML.
     *
     * @param label The green lead-in of the line.
     * @param message The text after the label.
     * @param copyableText Text shown after the message as a link that copies it, or undefined.
     */
    public writeConsoleSuccess( label: string, message: string, copyableText: string | undefined ): void {
        const consoleMessage = new ConsoleMessageModel();
        consoleMessage.timestamp = new Date();
        consoleMessage.label = label;
        consoleMessage.message = message;
        consoleMessage.copyableText = copyableText;
        consoleMessage.logType = LogTypes.success;
        consoleMessage.logId = nagId();
        this._consoleSuccessObservers.forEach( observer => {
            observer.next( consoleMessage );
        } );
    }

    public downloadLogZip(): void {
        this.bridge.ipc.send( 'settings:download-log' );
    }

    public downloadDataFilesZip(): void {
        this.bridge.ipc.send( 'settings:download-data-files' );
    }

    public showDataFolder(): void {
        this.bridge.ipc.send( 'settings:open-data-folder' );
    }

    public removeDkpAward( entry: DkpEntryModel ): void {
        this.bridge.ipc.send( 'dkp:remove', entry );
    }

    public quitApp( forceQuit: boolean = false ): void {
        this.flushPendingSettings();
        this.bridge.ipc.send( 'app:quit', forceQuit === true ? true : false );
    }

    public minimizeApp(): void {
        this.bridge.ipc.send( 'app:minimize' );
    }










    /**
     * Maximizes the main window, or restores it when it is already maximized.
     */
    public toggleMaximizeApp(): void {
        this.bridge.ipc.send( 'app:maximize:toggle' );
    }










    /**
     * Returns whether the main window is maximized now. The UI uses it at load, because the window
     * can already be maximized then.
     */
    public getIsMaximized(): Observable<boolean> {
        return new Observable<boolean>( ( observer: Observer<boolean> ) => {
            this.bridge.ipc.invoke<boolean>( 'app:maximize:get' )
                .then( isMaximized => {
                    this.ngZone.run( () => {
                        observer.next( isMaximized );
                        observer.complete();
                    } );
                } )
                .catch( error => {
                    this.ngZone.run( () => observer.error( error ) );
                } );
        } );
    }










    /**
     * Emits when the main window is maximized or restored, by the button or in another way.
     */
    public onMaximizedChanged(): Observable<boolean> {
        return this._maximizedChanged.asObservable();
    }

    public sendToTray(): void {
        this.bridge.ipc.send( 'app:minimize:tray' );
    }

    public updateLogFile( logFile: string ): void {
        this.bridge.ipc.send( 'log:select', logFile );
    }

    public updateVoiceIndex( index: number ): void {
        this.bridge.ipc.send( 'voice:select', index );
    }

    public clearTriggerHistory(): void {
        this.bridge.ipc.send( 'trigger:clear:history:all' );
    }

    public sendConsoleCommand( command: string ): void {
        this.bridge.ipc.send( 'console:command', command );
    }

    public saveCombatDatabase(db: ServerCombatModel): void {
        this.bridge.ipc.send( 'combat-database:put-server', db );
    }

    public disconnectChatRoom(): void {
        this.bridge.ipc.send( 'chat-room:disconnect' );
    }

    public changeCombatCharacter( characterId: string ): void {
        this.bridge.ipc.send( 'combat:character:change', characterId );
    }

    /**
     * Generic setting update function.
     * 
     * @param key The setting key.
     * @param value The setting value.
     * @param delay Wait the given milliseconds before sending changes.  If another change for the same key comes, the timeout is restarted.
     */
    public updateSetting<T>( key: string, value: T, delay: number = null, onExecuted: () => void = null ): void {
        
        if ( delay > 0 ) {

            // If there's a timer, clear it.
            if ( this._timeoutIds[ key ] > 0 ) {
                window.clearTimeout( this._timeoutIds[ key ] );
            }

            // Start a new timer.
            this._pendingSettings[ key ] = { value: value, onExecuted: onExecuted };
            this._timeoutIds[ key ] = window.setTimeout( () => {
                delete this._pendingSettings[ key ];
                this.bridge.ipc.send( 'settings:set', { key: key, value: value } );
                this._timeoutIds[ key ] = 0;
                if ( onExecuted ) {
                    onExecuted();
                }
            }, delay );
            
        } else {
            // A delayed change for this key must not fire or flush later and overwrite this newer
            // value.
            window.clearTimeout( this._timeoutIds[ key ] );
            delete this._pendingSettings[ key ];
            this.bridge.ipc.send( 'settings:set', { key: key, value: value } );
            this._timeoutIds[ key ] = 0;
            if ( onExecuted ) {
                onExecuted();
            }

        }

    }










    /**
     * Sends every setting that is still waiting on its delay, so a quit or reload does not lose it.
     */
    public flushPendingSettings(): void {
        for ( const key of Object.keys( this._pendingSettings ) ) {
            const pending = this._pendingSettings[ key ];
            delete this._pendingSettings[ key ];
            window.clearTimeout( this._timeoutIds[ key ] );
            this._timeoutIds[ key ] = 0;
            this.bridge.ipc?.send( 'settings:set', { key: key, value: pending.value } );
            pending.onExecuted?.();
        }
    }










    /**
     * Returns an observable that continually updates when the specified setting changess.
     * 
     * @param key The setting key.
     */
    public watchSetting<T>( key: string ): Observable<T> {
        return new Observable<T>( ( observer: Observer<T> ) => {

            let subject: ReplaySubject<any> = this._settingsWatchSubjects[ key ];

            if ( !subject ) {
                subject = new ReplaySubject<any>( 1 );
                this._settingsWatchSubjects[ key ] = subject;

                this.bridge.ipc.on( `settings:get:${key}:generic`, ( e, value: T ) => {
                    this.ngZone.run( () => {
                        subject.next( value );
                    } );
                } );

                this.bridge.ipc.send( 'settings:get', { key: key, subscribe: true } );
            }

            return subject.subscribe( observer );

        } );
    }

    /**
     * Returns the specified setting value.
     * 
     * @param key The setting key.
     */
    public getSetting<T>( key: string, cache: boolean = true ): Observable<T> {
        
        cache = cache !== false;

        if ( cache && this._settingsObservableCache[ key ] ) {
            return this._settingsObservableCache[ key ];

        } else {
            
            // We only need to create one observable for the cache.
            if ( !this._settingsObservableCache[ key ] ) {

                let cacheObs: Observable<T> = new Observable<T>( ( cacheObserver: Observer<T> ) => {
                    // This is called each time the observable is subscribed.
                    this._settingsCacheObservers[ key ] = this._settingsCacheObservers[ key ] ? this._settingsCacheObservers[ key ] : [];
                    this._settingsCacheObservers[ key ].push( cacheObserver );
                } );
                
                this._settingsObservableCache[ key ] = cacheObs;

            }

            let obs: Observable<T> = new Observable<T>( ( observer: Observer<T> ) => {

                // Create a new observer here that can be resolved by the ipc event.
                this.bridge.ipc.once( `settings:get:${key}:generic`, ( e, value: T ) => {
                    this.ngZone.run( () => {
                        
                        observer.next( value );
                        observer.complete();

                        if ( this._settingsCacheObservers[ key ]?.length > 0 ) {
                            // Notify all observers waiting for the original request to complete.
                            this._settingsCacheObservers[ key ].forEach( f => {
                                f.next( value );
                                f.complete();
                            } );

                            // Reset the cache
                            this._settingsCacheObservers[ key ] = [];
                            this._settingsObservableCache[ key ] = undefined;
                        }

                    } );
                } );
                this.bridge.ipc.send( 'settings:get', { key: key } );

            } );

            return obs;
        }
    }

    public renderActionToken( token: RenderTokenModel ): Observable<TokenChangeModel> {
        
        let obs: Observable<TokenChangeModel> = new Observable<TokenChangeModel>( ( observer: Observer<TokenChangeModel> ) => {
            this._tokenChangeObservers[ token.actionId ] = this._tokenChangeObservers[ token.actionId ] ? this._tokenChangeObservers[ token.actionId ] : [];
            this._tokenChangeObservers[ token.actionId ].push( observer );
        } );

        this.bridge.ipc.send( 'renderer:token:create', token );

        return obs;
    }

    public updateActionToken( token: RenderTokenModel ): void {
        this.bridge.ipc.send( 'renderer:token:update', token );
    }

    public destroyActionToken( actionId: string ): void {
        this.bridge.ipc.send( 'renderer:token:destroy', actionId );
    }

    public updateMasterVolume( masterVolume: number ): void {
        this.bridge.ipc.send( 'settings:set:masterVolume', masterVolume );
    }

    public updateFocusEffectSettings( model: FocusEffectSettings ): void {
        this.bridge.ipc.send( 'settings:set:focus-effects', model );
    }

    public updateEnableFct( enabled: boolean ): void {
        this.bridge.ipc.send( 'settings:set:fct', enabled );
    }

    public updateEnableFctShowCriticalsInline( enabled: boolean ): void {
        this.bridge.ipc.send( 'settings:set:fctShowCriticalsInline', enabled );
    }

    public updateDamageDealtOverlayId( overlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:damageDealtOverlayId', overlayId );
    }

    public updateDamageReceivedOverlayId( overlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:damageReceivedOverlayId', overlayId );
    }

    public sendTextToClipboard( value: string ): void {
        this.bridge.ipc.send( 'clipboard:writeText', value );
    }

    public markDkpEntriesAsEntered( entries: DkpEntryModel[] ): void {
        this.bridge.ipc.send( 'dkp:markAsEntered', entries );
    }

    public clearDkpLog(): void {
        this.bridge.ipc.send( 'dkp:reset' );
    }

    public showNewTriggerDialog( folderId?: string ): void {
        this.bridge.ipc.send( 'trigger:dialog:new', folderId );
    }

    public showEditTriggerDialog( triggerId: string ): void {
        this.bridge.ipc.send( 'trigger:dialog:edit', triggerId );
    }

    public closeThisChild(): void {
        this.bridge.ipc.send( 'window:child:close' );
    }

    public resizeTriggerWindow( width: number = null, height: number = null ): void {
        this.bridge.ipc.send( 'trigger:dialog:resize', { width: width, height: height } );
    }

    public mainWindowAngularReady(): void {
        this.bridge.ipc.send( 'main:angular-ready' );
    }

    public createChatRoom(): void {
        this.bridge.ipc.send( 'chat-room:start-chat-room' );
    }

    public joinChatRoom( link: string ): void {
        this.bridge.ipc.send( 'chat-room:join-chat-room', link );
    }

    public showSettingsWindow( name: 'combatStatistics' ): void {
        this.bridge.ipc.send( 'show-settings', name );
    }

    public findPlayerCharacterDeaths( logFile: string ): Observable<LogFileLocation[]> {
        let obs: Observable<LogFileLocation[]> = new Observable<LogFileLocation[]>( ( observer: Observer<LogFileLocation[]> ) => {
            
            let message = new IpcMessage( logFile );

            this.bridge.ipc.once( `death-recap:find-deaths:${message.id}`, ( e, deathsFound ) => {
                this.ngZone.run( () => {
                    observer.next( deathsFound );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'death-recap:find-deaths', message );

        } );

        return obs;
    }

    public showDeathRecap( logFileLoc: LogFileLocation, characterName: string, serverName: string ) {
        let message = new IpcMessage( { logFileLoc: logFileLoc, characterName: characterName, serverName: serverName } );
        this.bridge.ipc.send( 'window:death-recap', message );
    }

    public showGinaImportWindow(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'gina:dialog:import', ( e, loaded ) => {
                this.ngZone.run( () => {
                    observer.next( loaded );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'gina:dialog:import', null );

        } );

        return obs;
    }

    public showTriggerLibrary(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'trigger:dialog:library', ( e, loaded ) => {
                this.ngZone.run( () => {
                    observer.next( loaded );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:dialog:library', null );

        } );

        return obs;
    }

    public showLogSimulator(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'trigger:dialog:log-simulator', ( e, loaded ) => {
                this.ngZone.run( () => {
                    observer.next( loaded );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:dialog:log-simulator', null );

        } );

        return obs;
    }

    public showEasyWindow(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'trigger:dialog:easy-window', ( e, loaded ) => {
                this.ngZone.run( () => {
                    observer.next( loaded );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:dialog:easy-window', null );

        } );

        return obs;
    }

    public simulateLogParse( file: string ): void {
        this.bridge.ipc.send( 'log:simulate:file', file );
    }

    public simulateLogLines( lines: string[] ): void {
        this.bridge.ipc.send( 'log:simulate:lines', lines );
    }










    /**
     * Starts a log simulation.
     *
     * @param lines The log lines to simulate.
     * @param characterId The character whose log watcher runs the simulation.
     * @param lineIndex The line to start from, or null to start at the first line.
     * @param clearCooldowns If true, every trigger's cooldown ends before the first line.
     * @param clearEverything If true, a Clear All runs before the first line (cooldowns, counters,
     * variables, text and timers).
     * @returns The simulation id.  The observable errors with 'character-missing' or 'no-timestamp'
     * when the run could not start.
     */
    public beginSimulation( lines: string[], characterId: string, lineIndex: number | null = null,
        clearCooldowns: boolean = false, clearEverything: boolean = false ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'log:simulate:begin', ( e, simulationId, failureReason ) => {
                this.ngZone.run( () => {

                    // A null id means the main process refused to start the run.
                    if ( simulationId === null ) {
                        observer.error( failureReason );
                        return;
                    }

                    this._simProgress[ simulationId ] = [];

                    this.bridge.ipc.on( `simulation:${simulationId}:progress`, ( event: any, data: SimulationProgress ) => {
                        this.ngZone.run( () => {
                            this._simProgress[ simulationId ]?.forEach( f => {
                                f.next( data );

                                if (data.isComplete) {
                                    f.complete();
                                }
                            } );
                        } );
                    } );
                    
                    observer.next( simulationId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'log:simulate:begin', {
                lines: lines,
                characterId: characterId,
                lineIndex: lineIndex,
                clearCooldowns: clearCooldowns,
                clearEverything: clearEverything,
            } );

        } );

        return obs;
    }

    public getSimulationStatus( simulationId: string ): Observable<SimulationProgress> {
        let obs: Observable<SimulationProgress> = new Observable<SimulationProgress>( ( observer: Observer<SimulationProgress> ) => {
            this._simProgress[ simulationId ].push( observer );
        } );

        return obs;
    }

    public pauseSimulation( simulationId: string ): void {
        this.bridge.ipc.send( `log:simulation:${simulationId}:pause`, null );
    }

    public resumeSimulation( simulationId: string, lineIndex: number | null = null ): void {
        this.bridge.ipc.send( `log:simulation:${simulationId}:resume`, lineIndex );
    }

    public stopSimulation( simulationId: string ): void {
        this.bridge.ipc.send( `log:simulation:${simulationId}:stop`, null );
    }

    public createNewTriggers( model: TriggerModel[] ): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.once( 'trigger:mass-create', ( e, triggerIds ) => {
                this.ngZone.run( () => {
                    observer.next( triggerIds );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:mass-create', model );

        } );

        return obs;
    }

    public createNewTrigger( model: TriggerModel ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'trigger:create', ( e, triggerId ) => {
                this.ngZone.run( () => {
                    observer.next( triggerId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:create', model );

        } );

        return obs;
    }

    public getTriggers(): Observable<TriggerModel[]> {
        let obs: Observable<TriggerModel[]> = new Observable<TriggerModel[]>( ( observer: Observer<TriggerModel[]> ) => {
            
            this.bridge.ipc.invoke<TriggerModel[]>( 'trigger:get', null )
                .then( triggers => {
                    this.ngZone.run( () => {
                        observer.next( triggers );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public getTrigger( triggerId: string ): Observable<TriggerModel> {
        let obs: Observable<TriggerModel> = new Observable<TriggerModel>( ( observer: Observer<TriggerModel> ) => {
            
            this.bridge.ipc.invoke<TriggerModel>( 'trigger:get', triggerId )
                .then( trigger => {
                    this.ngZone.run( () => {
                        observer.next( trigger );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public searchTriggers( term: string, restrictByFolderIds?: string[] ): Observable<TriggerModel[]> {
        let obs: Observable<TriggerModel[]> = new Observable<TriggerModel[]>( ( observer: Observer<TriggerModel[]> ) => {
            
            this.bridge.ipc.invoke<TriggerModel[]>( 'trigger:search', { term: term, folderIds: restrictByFolderIds } )
                .then( triggers => {
                    this.ngZone.run( () => {
                        observer.next( triggers );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public searchTriggerProperties( phrase: string[], speakText: string[], displayText: string[], clipboardText: string[], name: string, comment: string ): Observable<TriggerModel[]> {
        let obs: Observable<TriggerModel[]> = new Observable<TriggerModel[]>( ( observer: Observer<TriggerModel[]> ) => {
            
            this.bridge.ipc.once( 'trigger:search:properties', ( e, triggers: TriggerModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( triggers );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:search:properties', { phrase: phrase, speakText: speakText, displayText: displayText, clipboardText: clipboardText, name: name, comment: comment } );

        } );

        return obs;
    }

    public searchForDuplicates( triggers: TriggerModel[] ): Observable<DuplicateTriggerAction[]> {
        let obs: Observable<DuplicateTriggerAction[]> = new Observable<DuplicateTriggerAction[]>( ( observer: Observer<DuplicateTriggerAction[]> ) => {
            
            this.bridge.ipc.once( 'trigger:strict-search:duplicates', ( e, result: DuplicateTriggerAction[] ) => {
                this.ngZone.run( () => {
                    observer.next( result );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:strict-search:duplicates', triggers );

        } );

        return obs;
    }

    public updateTrigger( model: TriggerModel ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'trigger:update', ( e, updated: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( updated );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:update', model );

        } );

        return obs;
    }

    /**
     * Updates all given triggers.
     * 
     * @returns Returns a list of triggers that failed to update.
     * 
     * @param triggers The list of triggers to update.
     */
    public updateTriggers( triggers: TriggerModel[] ): Observable<TriggerModel[]> {
        let obs: Observable<TriggerModel[]> = new Observable<TriggerModel[]>( ( observer: Observer<TriggerModel[]> ) => {
            
            this.bridge.ipc.once( 'trigger:update:batch', ( e, failed: TriggerModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( failed );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:update:batch', triggers );

        } );

        return obs;
    }










    /**
     * Ends the cooldown of a trigger the user just saved in the trigger editor, so it fires again
     * on the next matching line.
     *
     * @param triggerId The id of the saved trigger.
     */
    public resetTriggerCooldown( triggerId: string ): void {
        this.bridge.ipc.send( 'trigger:reset-cooldown', triggerId );
    }

    public deleteTrigger( triggerId: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'trigger:delete', ( e, deleted: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( deleted );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'trigger:delete', triggerId );

        } );

        return obs;
    }

    public getTriggerFolders(): Observable<TriggerFolder[]> {
        let obs: Observable<TriggerFolder[]> = new Observable<TriggerFolder[]>( ( observer: Observer<TriggerFolder[]> ) => {
            
            this.bridge.ipc.once( 'folders:get', ( e, folders: TriggerFolder[] ) => {
                this.ngZone.run( () => {
                    observer.next( folders );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'folders:get', null );

        } );

        return obs;
    }

    public updateTriggerFolders( folders: TriggerFolder[] ): Observable<TriggerFolder[]> {
        let obs: Observable<TriggerFolder[]> = new Observable<TriggerFolder[]>( ( observer: Observer<TriggerFolder[]> ) => {
            
            this.bridge.ipc.once( 'folders:update', ( e, updatedFolders: TriggerFolder[] ) => {
                this.ngZone.run( () => {
                    observer.next( updatedFolders );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'folders:update', folders );

        } );

        return obs;
    }

    /**
     * Returns a list of all stored variables.
     */
    public getStoredVariables(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.invoke<string[]>( 'trigger:get:stored-variables', null )
                .then( storedVariables => {
                    this.ngZone.run( () => {
                        observer.next( storedVariables );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public getCounterNames(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.invoke<string[]>( 'trigger:get:counters', null )
                .then( counterNames => {
                    this.ngZone.run( () => {
                        observer.next( counterNames );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public updateFctCombatGroup( model: FctCombatGroup, sort: string[] | undefined = undefined ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'overlay:update:combatGroup', ( e, combatGroupId: string ) => {
                this.ngZone.run( () => {
                    observer.next( combatGroupId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:update:combatGroup', { group: model, sort: sort } );

        } );

        return obs;
    }

    public getFctCombatGroups(): Observable<FctCombatGroup[]> {
        let obs: Observable<FctCombatGroup[]> = new Observable<FctCombatGroup[]>( ( observer: Observer<FctCombatGroup[]> ) => {
                
                this.bridge.ipc.once( 'overlay:get:combatGroups', ( e, combatGroups: FctCombatGroup[] ) => {
                    this.ngZone.run( () => {
                        observer.next( combatGroups.map( f => FctCombatGroup.hydrateModel( f ) ) );
                        observer.complete();
                    } );
                } );
                this.bridge.ipc.send( 'overlay:get:combatGroups', null );
    
        } );

        return obs;
    }

    public getFctCombatGroup( combatGroupId: string ): Observable<FctCombatGroup> {
        let obs: Observable<FctCombatGroup> = new Observable<FctCombatGroup>( ( observer: Observer<FctCombatGroup> ) => {
                
            this.bridge.ipc.once( 'overlay:get:combatGroup', ( e, combatGroup: FctCombatGroup ) => {
                this.ngZone.run( () => {
                    observer.next( FctCombatGroup.hydrateModel( combatGroup ) );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:get:combatGroup', combatGroupId );
    
        } );

        return obs;
    }

    public deleteFctCombatGroup( combatGroupId: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'overlay:delete:combatGroup', ( e, deleted: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( deleted );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:delete:combatGroup', combatGroupId );

        } );

        return obs;
    }

    public createNewOverlayWindow( model: OverlayWindowModel ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'overlay:create', ( e, overlayId ) => {
                this.ngZone.run( () => {
                    observer.next( overlayId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:create', model );

        } );

        return obs;
    }

    public getOverlayWindows(): Observable<OverlayWindowModel[]> {
        let obs: Observable<OverlayWindowModel[]> = new Observable<OverlayWindowModel[]>( ( observer: Observer<OverlayWindowModel[]> ) => {
            
            this.bridge.ipc.once( 'overlay:get', ( e, overlays: OverlayWindowModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( overlays );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:get', null );

        } );

        return obs;
    }

    public getOverlayWindow( overlayId: string ): Observable<OverlayWindowModel> {
        let obs: Observable<OverlayWindowModel> = new Observable<OverlayWindowModel>( ( observer: Observer<OverlayWindowModel> ) => {
            
            this.bridge.ipc.once( 'overlay:get', ( e, overlay: OverlayWindowModel ) => {
                this.ngZone.run( () => {
                    observer.next( overlay );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:get', overlayId );

        } );

        return obs;
    }

    public updateOverlayWindow( model: OverlayWindowModel ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'overlay:update', ( e, updated: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( updated );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:update', model );

        } );

        return obs;
    }

    public undoOverlayPositionChanges(): void {
        this.bridge.ipc.send( 'renderer:reset:overlayDimensions', null );
    }

    public saveUpdatedOverlayPositions(): void {
        this.bridge.ipc.send( 'renderer:save:overlayDimensions', null );
    }

    // TODO: Determine wtf this was?
    // public updateOverlaysPositions( overlays: OverlayWindowModel[] ): Observable<boolean> {
    //     let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
    //         this.bridge.ipc.once( 'overlays:update:position', ( e, updated: boolean ) => {
    //             this.ngZone.run( () => {
    //                 observer.next( updated );
    //                 observer.complete();
    //             } );
    //         } );
    //         this.bridge.ipc.send( 'overlays:update:position', overlays );

    //     } );

    //     return obs;
    // }

    /**
     * Deletes an overlay.
     *
     * @param overlayId The id of the overlay to delete.
     * @param replacementOverlayId The Floating Combat Text overlay that takes over the overlay's
     *                             combat groups.
     */
    public deleteOverlayWindow( overlayId: string, replacementOverlayId?: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'overlay:delete', ( e, deleted: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( deleted );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:delete', { overlayId, replacementOverlayId } );

        } );

        return obs;
    }

    public createCharacter( model: CharacterModel ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'character:create', ( e, characterId: string ) => {
                this.ngZone.run( () => {
                    observer.next( characterId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:create', model );

        } );

        return obs;
    }

    public getCharacters(): Observable<CharacterModel[]> {
        let obs: Observable<CharacterModel[]> = new Observable<CharacterModel[]>( ( observer: Observer<CharacterModel[]> ) => {
            
            this.bridge.ipc.once( 'character:get', ( e, characters: CharacterModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( characters.map( c => Object.assign( new CharacterModel(), c ) ) );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:get', null );

        } );

        return obs;
    }

    public getCharacter( characterId: string ): Observable<CharacterModel> {
        let obs: Observable<CharacterModel> = new Observable<CharacterModel>( ( observer: Observer<CharacterModel> ) => {
            
            this.bridge.ipc.once( 'character:get', ( e, character: CharacterModel ) => {
                this.ngZone.run( () => {
                    observer.next( character );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:get', characterId );

        } );

        return obs;
    }

    public updateCharacter( model: CharacterModel ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'character:update', ( e, updated: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( updated );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:update', model );

        } );

        return obs;
    }

    public deleteCharacter( characterId: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'character:delete', ( e, deleted: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( deleted );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:delete', characterId );

        } );

        return obs;
    }

    public getTriggerProfiles(): Observable<TriggersProfileModel[]> {
        let obs: Observable<TriggersProfileModel[]> = new Observable<TriggersProfileModel[]>( ( observer: Observer<TriggersProfileModel[]> ) => {
            
            this.bridge.ipc.once( 'character:get:triggerProfiles', ( e, triggerProfiles: TriggersProfileModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( triggerProfiles.map( c => Object.assign( new TriggersProfileModel(), c ) ) );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:get:triggerProfiles', null );

        } );

        return obs;
    }

    public updateTriggerProfile( model: TriggersProfileModel ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'character:save:triggerProfile', ( e, profileId: string ) => {
                this.ngZone.run( () => {
                    observer.next( profileId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:save:triggerProfile', model );

        } );

        return obs;
    }

    public deleteTriggerProfile( profileId: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'character:delete:triggerProfile', ( e, deleted: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( deleted );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'character:delete:triggerProfile', profileId );

        } );

        return obs;
    }

    public getEqInstallFolder(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:everquest-folder', ( e, folder: string ) => {
                this.ngZone.run( () => {
                    observer.next( folder );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:everquest-folder', null );

        } );

        return obs;
    }

    public clearEqSpellIcons(): void {
        this.bridge.ipc.send( 'game-resources:clear:eq:icons' );
    }

    public getEqSpellIcons(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.once( 'game-resources:get:eq:icons', ( e, icons: string[] ) => {
                this.ngZone.run( () => {
                    observer.next( icons );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.once( 'game-resources:get:eq:icons:error', ( e, error: BasicError ) => {
                this.ngZone.run( () => {
                    observer.error( error );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'game-resources:get:eq:icons', null );

        } );

        return obs;
    }

    public setEqInstallFolder( folder: string ): void {
        this.bridge.ipc.send( 'settings:set:everquest-folder', folder );
    }

    public enableOverlayEditMode( overlayId: string ): void {
        this.bridge.ipc.send( 'overlay:enable-edit', overlayId );
    }

    public arrangeOverlays(): void {
        this.bridge.ipc.send( 'renderer:arrange-overlays' );
    }

    public endArrangeOverlays(): void {
        this.bridge.ipc.send( 'renderer:end-arrange-overlays' );
    }

    public disableOverlayEditMode( overlayId: string ): void {
        this.bridge.ipc.send( 'overlay:disable-edit', overlayId );
    }

    public showEditOverlayDialog( overlayId: string ): void {
        this.bridge.ipc.send( 'overlay:dialog:edit', overlayId );
    }

    /**
     * Shows the overlay arrangement dialog.
     * 
     * @returns Returns an observable that will emit a boolean value when the 
     *  dialog is closed. The value will be true if the user saved the 
     *  arrangement, false if they canceled.
     */
    public showArrangeOverlaysDialog(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'overlay:dialog:arrange-done', ( e, updated: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( updated );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:dialog:arrange' );

        } );

        return obs;
    }

    public broadcastOverlayModel( overlay: OverlayWindowModel ): void {
        this.bridge.ipc.send( 'overlay:broadcast', overlay );
    }

    public sendOverlayComponent( component: any ): void {
        this.bridge.ipc.send( 'overlay:send:component', component );
    }

    public highlightOverlay( overlayId: string ): void {
        this.bridge.ipc.send( 'overlay:highlight', overlayId );
    }

    public dimOverlay( overlayId: string ): void {
        this.bridge.ipc.send( 'overlay:dim', overlayId );
    }

    public requestTick(): void {
        this.bridge.ipc.send( 'app:request:tick', null );
    }

    public sendTestFn( rawLogLine: string ): void {
        this.bridge.ipc.send( 'log:send:raw', rawLogLine );
    }

    public sendOverlayToOrigin( overlayId: string, displayId: number ): void {
        this.bridge.logger.info( `[IpcService:sendOverlayToOrigin] Sending overlay ${overlayId} to display ${displayId}` );
        this.bridge.ipc.send( 'overlay:send-to-origin', { overlayId: overlayId, displayId: displayId } );
    }










    /**
     * Moves an overlay to a position on a display, and resizes it when a size is given, as done on
     * the overlay map.
     * 
     * @param overlayId The id of the overlay to move.
     * @param displayId The id of the display the overlay is dropped on.
     * @param x The new left edge, relative to the display.
     * @param y The new top edge, relative to the display.
     * @param width The new width, when the overlay was resized; left out to keep its size.
     * @param height The new height, when the overlay was resized; left out to keep its size.
     */
    public moveOverlayTo( overlayId: string, displayId: number, x: number, y: number, width?: number, height?: number ): void {
        this.bridge.ipc.send( 'overlay:move-to', { overlayId: overlayId, displayId: displayId, x: x, y: y, width: width, height: height } );
    }










    public getAudioFiles(): Observable<FileModel[]> {
        let obs: Observable<FileModel[]> = new Observable<FileModel[]>( ( observer: Observer<FileModel[]> ) => {
            
            this.bridge.ipc.once( 'audio-file:get', ( e, audioFiles: FileModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( audioFiles );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'audio-file:get', null );

        } );

        return obs;
    }

    public getAudioFileData(): Observable<PackageFileModel[]> {
        let obs: Observable<PackageFileModel[]> = new Observable<PackageFileModel[]>( ( observer: Observer<PackageFileModel[]> ) => {
            
            this.bridge.ipc.once( 'audio-file:getData', ( e, audioFiles: PackageFileModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( audioFiles );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'audio-file:getData', null );

        } );

        return obs;
    }

    public getAudioFileUrl( fileId: string ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'audio-file:get:url', ( e, fileUrl: string ) => {
                this.ngZone.run( () => {
                    observer.next( fileUrl );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'audio-file:get:url', fileId );

        } );

        return obs;
    }

    public importPackageFile( file: PackageFileModel ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {

            this.bridge.ipc.invoke<string>( 'file:importFromPackage', file )
                .then( fileId => {
                    this.ngZone.run( () => {
                        observer.next( fileId );
                        observer.complete();
                    } );
                } )
                .catch( error => {
                    this.ngZone.run( () => observer.error( error ) );
                } );

        } );

        return obs;
    }










    /**
     * Installs the given trigger package. The result says which of its triggers were skipped or
     * corrected, and why. The observable ends without a value when the user cancels the overlay
     * choice, and with an error when the install fails or the main process stays silent.
     * The time spent in the overlay choice does not count, because the user needs time to choose.
     * 
     * @param triggerPackage The trigger package to install.
     */
    public installTriggerPackage( triggerPackage: TriggerPackageMetaModel ): Observable<ShareInstallResult> {
        const obs: Observable<ShareInstallResult> = new Observable<ShareInstallResult>( ( observer: Observer<ShareInstallResult> ) => {

            let wasCancelled = false;
            let timeoutHandle: ReturnType<typeof setTimeout> = null;

            const stopWaiting = (): void => {
                if ( timeoutHandle !== null ) {
                    clearTimeout( timeoutHandle );
                    timeoutHandle = null;
                }
            };

            const startWaiting = (): void => {
                stopWaiting();
                timeoutHandle = setTimeout( () => {
                    this.ngZone.run( () => observer.error( new Error( 'The install did not finish in time.' ) ) );
                }, this.packageReplyTimeoutMilliseconds );
            };

            const promptSubscription = this.missingPackageOverlayFound().subscribe( () => stopWaiting() );
            const answerSubscription = this.overlayChoiceFinished.subscribe( cancelled => {
                wasCancelled = cancelled;
                startWaiting();
            } );

            this.bridge.ipc.once( 'pkg:install', ( e, installComplete: boolean, repairReport: ShareInstallResult ) => {
                stopWaiting();
                this.ngZone.run( () => {
                    if ( wasCancelled ) {
                        observer.complete();
                    } else if ( repairReport === null || repairReport === undefined ) {
                        // The main process sends no report when the install itself threw an error.
                        observer.error( new Error( 'The install failed in the main process.' ) );
                    } else {
                        observer.next( Object.assign( new ShareInstallResult(), repairReport, { installComplete: installComplete } ) );
                        observer.complete();
                    }
                } );
            } );
            startWaiting();
            this.bridge.ipc.send( 'pkg:install', triggerPackage );

            return () => {
                stopWaiting();
                promptSubscription.unsubscribe();
                answerSubscription.unsubscribe();
            };

        } );

        return obs;
    }










    /**
     * Removes the given trigger package. The observable emits false when the removal failed, and
     * ends with an error when the main process stays silent.
     *
     * @param packageId The id of the package to remove.
     */
    public uninstallTriggerPackage( packageId: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {

            this.bridge.ipc.once( 'pkg:uninstall', ( e, complete: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( complete );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'pkg:uninstall', packageId );

        } );

        return obs.pipe( timeout( this.packageReplyTimeoutMilliseconds ) );
    }

    public isPackageInstalled( packageId: string ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {

            this.bridge.ipc.once( `pkg:isInstalled:${packageId}`, ( e, installed: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( installed );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'pkg:isInstalled', packageId );

        } );

        return obs;
    }

    public getInstalledPackages(): Observable<TriggerPackageVersion[]> {
        let obs: Observable<TriggerPackageVersion[]> = new Observable<TriggerPackageVersion[]>( ( observer: Observer<TriggerPackageVersion[]> ) => {

            this.bridge.ipc.once( 'pkg:get:installed', ( e, installed: TriggerPackageVersion[] ) => {
                this.ngZone.run( () => {
                    observer.next( installed );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'pkg:get:installed' );

        } );

        return obs;
    }










    /**
     * Installs the given quick share. The result says which of its triggers were skipped or
     * corrected, and why.
     * 
     * @param quickShare The quick share to install.
     */
    public installQuickShare( quickShare: QuickShareMetaModel ): Observable<ShareInstallResult> {
        const obs: Observable<ShareInstallResult> = new Observable<ShareInstallResult>( ( observer: Observer<ShareInstallResult> ) => {

            this.bridge.ipc.once( 'quickShare:install', ( e, installComplete: boolean, repairReport: ShareInstallResult ) => {
                this.ngZone.run( () => {
                    observer.next( Object.assign( new ShareInstallResult(), repairReport, { installComplete: installComplete } ) );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'quickShare:install', quickShare );

        } );

        return obs;
    }










    /**
     * Sends the report of a finished install to the main process, which writes it to the app log
     * and the Nag console.
     *
     * @param installReport The report of the install, with its skipped sounds.
     */
    public logShareInstallReport( installReport: ShareInstallReport ): void {
        this.bridge.ipc.send( 'pkg:install-report', installReport );
    }










    /**
     * Asks the app to clean the triggers, folders and overlays of the given quick shares, before
     * the receive dialog reads them. A share that can not be used comes back with a null model.
     *
     * @param quickShares The quick shares to clean.
     */
    public sanitizeQuickShares( quickShares: QuickShareMetaModel[] ): Observable<SanitizedQuickShare[]> {
        const obs = new Observable<SanitizedQuickShare[]>( ( observer: Observer<SanitizedQuickShare[]> ) => {

            this.bridge.ipc.once( 'quickShare:sanitize', ( e, sanitizedShares: SanitizedQuickShare[] ) => {
                this.ngZone.run( () => {
                    observer.next( sanitizedShares.map( share => {
                        const repairReport = Object.assign( new ShareInstallResult(), share.repairReport, { installComplete: true } );
                        return Object.assign( new SanitizedQuickShare(), share, { repairReport: repairReport } );
                    } ) );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'quickShare:sanitize', quickShares );

        } );

        return obs;
    }










    /**
     * Saves the given sound file.  When the sound can't be saved, the user is
     * told and null is returned, so the caller keeps the current selection.
     *
     * @param file The sound file the user picked.
     */
    public saveAudioFile( file: File ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            const name = file?.name ?? '';

            const allowedExtensions = [ '.mp3', '.ogg', '.m4a', '.opus', '.webm', '.aac' ];
            const ext = name.lastIndexOf( '.' ) > -1 ? name.slice( name.lastIndexOf( '.' ) ).toLowerCase() : '';
            if ( !allowedExtensions.includes( ext ) ) {
                this.snackBar.open( `Only audio files of type ${allowedExtensions.join( ', ' )} are supported!  Your selection was not changed.`, 'Dismiss', { duration: 8000 } );
                observer.next( null );
                observer.complete();
                return;
            }

            let reader = new FileReader();
            reader.onload = () => {
                if ( reader.readyState === 2 ) {
                    this.bridge.ipc.send( 'audio-file:save', { name: name, arrayBuffer: reader.result } );
                }
            };
            reader.readAsArrayBuffer( file );

            this.bridge.ipc.once( 'audio-file:save', ( e, fileId: string ) => {
                this.ngZone.run( () => {
                    if ( !fileId ) {
                        this.snackBar.open( 'The sound could not be saved.  Your selection was not changed.', 'Dismiss', { duration: 8000 } );
                    }
                    observer.next( fileId );
                    observer.complete();
                } );
            } );

        } );

        return obs;
    }

    public importAudioFile( filename: string ): Observable<string|undefined> {
        let obs: Observable<string|undefined> = new Observable<string|undefined>( ( observer: Observer<string|undefined> ) => {

            this.bridge.ipc.once( 'audio-file:import', ( e, fileId: string | undefined ) => {
                this.ngZone.run( () => {
                    observer.next( fileId ?? undefined );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'audio-file:import', filename );

        } );

        return obs;
    }

    public getPhoneticTransforms(): Observable<Record<string, string>> {
        let obs: Observable<Record<string, string>> = new Observable<Record<string, string>>( ( observer: Observer<Record<string, string>> ) => {
            
            this.bridge.ipc.once( 'settings:get:phonetic-transforms', ( e, phoneticTransforms: Record<string, string> ) => {
                this.ngZone.run( () => {
                    observer.next( phoneticTransforms );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:phonetic-transforms', null );

        } );

        return obs;
    }

    public savePhoneticTransforms( transforms: Record<string, string> ): void {
        this.bridge.ipc.send( 'settings:set:phonetic-transforms', transforms );
    }

    public getAuthor(): Observable<AuthorModel> {
        let obs: Observable<AuthorModel> = new Observable<AuthorModel>( ( observer: Observer<AuthorModel> ) => {
            
            this.bridge.ipc.once( 'settings:get:author', ( e, author: AuthorModel ) => {
                this.ngZone.run( () => {
                    observer.next( author );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:author', null );

        } );

        return obs;
    }

    public resetHiddenModalIds(): void {
        this.bridge.ipc.send( 'settings:set:hidden-modal-ids', [] );
    }

    public saveHiddenModalIds( hiddenModalIds: string[] ): void {
        this.bridge.ipc.send( 'settings:set:hidden-modal-ids', hiddenModalIds );
    }

    public addHiddenModalIds( modalId: string ): void {
        this.bridge.ipc.send( 'settings:set:hidden-modal-ids:add', modalId );
    }

    public getHiddenModalIds(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.once( 'settings:get:hidden-modal-ids', ( e, hiddenModalIds: string[] ) => {
                this.ngZone.run( () => {
                    observer.next( hiddenModalIds );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:hidden-modal-ids', null );

        } );

        return obs;
    }

    public saveDetrimentalOverlayId( detrimentalOverlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:detrimentalOverlayId', detrimentalOverlayId );
    }

    public getDetrimentalOverlayId(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:detrimentalOverlayId', ( e, detrimentalOverlayId: string ) => {
                this.ngZone.run( () => {
                    observer.next( detrimentalOverlayId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:detrimentalOverlayId', null );

        } );

        return obs;
    }

    public saveBeneficialOverlayId( beneficialOverlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:beneficialOverlayId', beneficialOverlayId );
    }

    public getBeneficialOverlayId(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:beneficialOverlayId', ( e, beneficialOverlayId: string ) => {
                this.ngZone.run( () => {
                    observer.next( beneficialOverlayId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:beneficialOverlayId', null );

        } );

        return obs;
    }

    public saveAlertOverlayId( alertOverlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:alertOverlayId', alertOverlayId );
    }

    public getAlertOverlayId(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:alertOverlayId', ( e, alertOverlayId: string ) => {
                this.ngZone.run( () => {
                    observer.next( alertOverlayId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:alertOverlayId', null );

        } );

        return obs;
    }

    public saveDamageDealtOverlayId( damageDealtOverlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:damageDealtOverlayId', damageDealtOverlayId );
    }

    public getDamageDealtOverlayId(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:damageDealtOverlayId', ( e, damageDealtOverlayId: string ) => {
                this.ngZone.run( () => {
                    observer.next( damageDealtOverlayId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:damageDealtOverlayId', null );

        } );

        return obs;
    }

    public saveDamageReceivedOverlayId( damageReceivedOverlayId: string ): void {
        this.bridge.ipc.send( 'settings:set:damageReceivedOverlayId', damageReceivedOverlayId );
    }

    public getDamageReceivedOverlayId(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:damageReceivedOverlayId', ( e, damageReceivedOverlayId: string ) => {
                this.ngZone.run( () => {
                    observer.next( damageReceivedOverlayId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:damageReceivedOverlayId', null );

        } );

        return obs;
    }

    public saveFctStyles( fctStyles: FctStylesModel ): void {
        this.bridge.ipc.send( 'settings:set:fctStyles', fctStyles );
    }

    public getFctStyles(): Observable<FctStylesModel> {
        let obs: Observable<FctStylesModel> = new Observable<FctStylesModel>( ( observer: Observer<FctStylesModel> ) => {
            
            this.bridge.ipc.once( 'settings:get:fctStyles', ( e, fctStyles: FctStylesModel ) => {
                this.ngZone.run( () => {
                    observer.next( fctStyles );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:fctStyles', null );

        } );

        return obs;
    }

    public saveSetupCompleted( completed: boolean ): void {
        completed = !!completed;
        this.bridge.ipc.send( 'settings:set:setupCompleted', completed );
    }

    public getSetupCompleted(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {

            this.bridge.ipc.invoke<boolean>( 'settings:get:setupCompleted' )
                .then( setupCompleted => {
                    this.ngZone.run( () => {
                        observer.next( setupCompleted );
                        observer.complete();
                    } );
                } );

        } );

        return obs;
    }

    public scrapeEqSpellResourceSpell( url: string ): Observable<ScrapedSpell> {
        let obs: Observable<ScrapedSpell> = new Observable<ScrapedSpell>( ( observer: Observer<ScrapedSpell> ) => {

            this.bridge.ipc.invoke<ScrapedSpell>( 'scraper:get:eqsr-spell', url )
                .then( spell => {
                    this.ngZone.run( () => {
                        observer.next( spell );
                        observer.complete();
                    } );
                } )
                .catch( error => {
                    this.ngZone.run( () => observer.error( error ) );
                } );

        } );

        return obs;
    }

    public scrapeEqSpellResourceItemClickInfo( url: string ): Observable<ScrapedClickEffect> {
        let obs: Observable<ScrapedClickEffect> = new Observable<ScrapedClickEffect>( ( observer: Observer<ScrapedClickEffect> ) => {

            this.bridge.ipc.invoke<ScrapedClickEffect>( 'scraper:get:eqsr-itemClick', url )
                .then( spell => {
                    this.ngZone.run( () => {
                        observer.next( spell );
                        observer.complete();
                    } );
                } )
                .catch( error => {
                    this.ngZone.run( () => observer.error( error ) );
                } );

        } );

        return obs;
    }

    public getCharacterOptions(logsPath: string): Observable<Record<string, CharacterModel[]>> {
        let obs: Observable<Record<string, CharacterModel[]>> = new Observable<Record<string, CharacterModel[]>>( ( observer: Observer<Record<string, CharacterModel[]>> ) => {

            this.bridge.ipc.invoke<Record<string, CharacterModel[]>>( 'character:get:options', logsPath )
                .then( characterOptions => {
                    this.ngZone.run( () => {
                        // Hydrate the models
                        Object.keys( characterOptions ).forEach( key => {
                            characterOptions[ key ] = characterOptions[ key ].map( c => Object.assign( new CharacterModel(), c ) );
                        } );
                        observer.next( characterOptions );
                        observer.complete();
                    } );
                } );

        } );

        return obs;
    }

    public saveAuthor( author: AuthorModel ): void {
        this.bridge.ipc.send( 'settings:set:author', author );
    }

    public getIgnoredGinaObjects(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.once( 'settings:get:ignore-gina-objects', ( e, ignoredGinaObjects: string[] ) => {
                this.ngZone.run( () => {
                    observer.next( ignoredGinaObjects );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:ignore-gina-objects', null );

        } );

        return obs;
    }

    public saveIgnoredGinaObjects( ignoredGinaObjects: string[] ): void {
        this.bridge.ipc.send( 'settings:set:ignore-gina-objects', ignoredGinaObjects );
    }

    /**
     * Returns the GINA configuration file if the GINA data folder was found.
     */
    public getGinaConfiguration( refreshCache: boolean = false ): Observable<GinaConfiguration> {
        
        if ( refreshCache === true ) {
            this._ginaConfigCache = null;
        }

        let obs: Observable<GinaConfiguration> = new Observable<GinaConfiguration>( ( observer: Observer<GinaConfiguration> ) => {
            if ( this._ginaConfigCache === null ) {
                this.bridge.ipc.once( 'gina:get:configuration', ( e, ginaConfig: GinaConfiguration ) => {
                    this.ngZone.run( () => {

                        // Null means the GINA file was missing, unreadable or malformed.
                        if ( ginaConfig === null || ginaConfig === undefined ) {
                            observer.next( null );
                            observer.complete();
                            return;
                        }

                        // Because the source is XML, we need to process all arrays so that even if an array has a single element it's still an array.  I just don't want a bunch of "if property is array" statements in other areas of the code.
                        const behaviorGroups = ginaConfig.BehaviorGroups;
                        if ( behaviorGroups?.Behavior !== undefined && !( behaviorGroups.Behavior instanceof Array ) ) {
                            behaviorGroups.Behavior = [ behaviorGroups.Behavior ];
                        }

                        const phoneticTransforms = ginaConfig.Settings?.PhoneticTransforms;
                        if ( phoneticTransforms && !( phoneticTransforms.Transform instanceof Array ) ) {
                            phoneticTransforms.Transform = [ phoneticTransforms.Transform ];
                        }

                        if ( ginaConfig.TriggerGroups ) {
                            this.processGinaTriggerGroup( ginaConfig.TriggerGroups );
                        }

                        this._ginaConfigCache = ginaConfig;
                        observer.next( ginaConfig );
                        observer.complete();

                    } );
                } );
                this.bridge.ipc.send( 'gina:get:configuration', null );
            } else {
                
                observer.next( this._ginaConfigCache );
                observer.complete();
            }

        } );

        return obs;
    }

    private processGinaTriggerGroup( groups: GinaTriggerGroups ): void {

        if ( !( groups.TriggerGroup instanceof Array ) ) {
            groups.TriggerGroup = [ groups.TriggerGroup ];
        }

        groups.TriggerGroup.forEach( group => {

            if ( group.Triggers != null && !( group.Triggers.Trigger instanceof Array ) ) {
                group.Triggers.Trigger = [ group.Triggers.Trigger ];
            }

            group.Triggers?.Trigger.forEach( trigger => {

                if ( trigger.TimerEarlyEnders?.EarlyEnder != null && !( trigger.TimerEarlyEnders.EarlyEnder instanceof Array ) ) {
                    trigger.TimerEarlyEnders.EarlyEnder = [ trigger.TimerEarlyEnders.EarlyEnder ];
                }

            } );

            if ( group.TriggerGroups?.TriggerGroup != null ) {
                this.processGinaTriggerGroup( group.TriggerGroups );
            }

        } );

    }

    public getTags(): Observable<Record<string, Tag>> {
        let obs: Observable<Record<string, Tag>> = new Observable<Record<string, Tag>>( ( observer: Observer<Record<string, Tag>> ) => {
            
            this.bridge.ipc.once( 'tags:get', ( e, tags: Tag[] ) => {
                this.ngZone.run( () => {

                    let tagDictionary: Record<string, Tag> = {};
                    tags.forEach( t => tagDictionary[ t.tagId ] = t );

                    observer.next( tagDictionary );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'tags:get', null );

        } );

        return obs;
    }

    public createTag( model: Tag ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'tags:create', ( e, tagId: string ) => {
                this.ngZone.run( () => {
                    observer.next( tagId );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'tags:create', model );

        } );

        return obs;
    }

    public updateTag( model: Tag ): void {
        this.bridge.ipc.send( 'tags:update', model );
    }

    public deleteTag( tagId: string ): void {
        this.bridge.ipc.send( 'tags:delete', tagId );
    }

    public getEverquestZones(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.once( 'zones:get:everquest', ( e, zones: string[] ) => {
                this.ngZone.run( () => {
                    observer.next( zones );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'zones:get:everquest', null );

        } );

        return obs;
    }

    public sendTestModel( displayText: string ): void {
        this.bridge.ipc.send( 'overlay:send:component', {
            action: {
                displayText: displayText, // `Target Name --== Dot Name ==--`,
                actionType: ActionTypes.DotTimer,
                duration: 2 * 6,
            },
            // action: { displayText: `Dot Name --== {1} ==--` },
            overlayId : 'L3Yrmot0B5F4P0Pa',
            matches : [],
        } );
    }

    public updateEnableQuickShareImports( enabled: boolean ): void {
        this.bridge.ipc.send( 'settings:set:quickShareImports', enabled );
    }

    public getEnableQuickShareImports(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'settings:get:quickShareImports', ( e, enabled: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( enabled );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:quickShareImports', null );

        } );

        return obs;
    }

    public updateEnableGlowOnStartup( enabled: boolean ): void {
        this.bridge.ipc.send( 'settings:set:glowOnStartup', enabled );
    }

    public getEnableGlowOnStartup(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'settings:get:glowOnStartup', ( e, enabled: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( enabled );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:glowOnStartup', null );

        } );

        return obs;
    }

    public updateQuickShareAuthorsListType( listType: QuickShareAuthorListTypes ): void {
        this.bridge.ipc.send( 'settings:set:quickShareAuthorsListType', listType );
    }

    public getQuickShareAuthorsListType(): Observable<QuickShareAuthorListTypes> {
        let obs: Observable<QuickShareAuthorListTypes> = new Observable<QuickShareAuthorListTypes>( ( observer: Observer<QuickShareAuthorListTypes> ) => {
            
            this.bridge.ipc.once( 'settings:get:quickShareAuthorsListType', ( e, enabled: QuickShareAuthorListTypes ) => {
                this.ngZone.run( () => {
                    observer.next( enabled );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:quickShareAuthorsListType', null );

        } );

        return obs;
    }

    public updateQuickShareAuthorsList( list: string[] ): void {
        this.bridge.ipc.send( 'settings:set:quickShareAuthorsList', list );
    }

    public getQuickShareAuthorsList(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
            
            this.bridge.ipc.once( 'settings:get:quickShareAuthorsList', ( e, enabled: string[] ) => {
                this.ngZone.run( () => {
                    observer.next( enabled );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:quickShareAuthorsList', null );

        } );

        return obs;
    }

    public updateMinimizeToTrayOnLoad( enabled: boolean ): void {
        this.bridge.ipc.send( 'settings:set:minimizeToTrayOnLoad', enabled );
    }

    public getMinimizeToTrayOnLoad(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
            
            this.bridge.ipc.once( 'settings:get:minimizeToTrayOnLoad', ( e, enabled: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( enabled );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:minimizeToTrayOnLoad', null );

        } );

        return obs;
    }

    public setLastUpdatedNotesViewed( version: string ): void {
        this.bridge.ipc.send( 'settings:set:lastViewedUpdateNotes', version );
    }

    public getLastUpdateNotesViewed(): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
            
            this.bridge.ipc.once( 'settings:get:lastViewedUpdateNotes', ( e, version: string ) => {
                this.ngZone.run( () => {
                    observer.next( version );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:lastViewedUpdateNotes', null );

        } );

        return obs;
    }

    public showUpdateNotesWindow( versionTag: string | undefined ): void {
        this.bridge.ipc.send( 'window:update-notes:show', versionTag );
    }
    
    public updateDeathRecapPreferences( model: DeathRecapPreferences ): void {
        this.bridge.ipc.send( 'settings:set:deathRecap', model );
    }










    /**
     * Saves the Push Recap settings in the main process.
     *
     * @param model The settings to store.
     */
    public updatePushRecapPreferences( model: PushRecapPreferences ): void {
        this.bridge.ipc.send( 'settings:set:pushRecap', model );
    }










    /**
     * Asks the main process for the stored Push Recap settings.
     */
    public getPushRecapPreferences(): Observable<PushRecapPreferences> {
        const obs: Observable<PushRecapPreferences> = new Observable<PushRecapPreferences>( ( observer ) => {

            this.bridge.ipc.once( 'settings:get:pushRecap', ( e, model: PushRecapPreferences ) => {
                this.ngZone.run( () => {
                    observer.next( model );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:pushRecap', null );

        } );

        return obs;
    }










    /**
     * Emits when the Push Recap settings change anywhere in the app.
     */
    public onPushRecapPreferencesChanged(): Observable<PushRecapPreferences> {
        return this._pushRecapPreferencesChanged.asObservable();
    }










    /**
     * Emits when a recap is saved, deleted or cleared, so the Push tab can reload.
     */
    public onPushRecapsChanged(): Observable<void> {
        return this._pushRecapsChanged.asObservable();
    }










    /**
     * Lists the saved recaps without the per-player detail, which is fetched on demand.
     */
    public getPushRecaps(): Observable<PushRecapSummary[]> {
        return this.requestPushRecaps<PushRecapSummary[]>( 'push-recaps:list', {} );
    }










    /**
     * Fetches one saved recap with its per-player detail.
     *
     * @param id The recap id.
     */
    public getPushRecap( id: string ): Observable<PushRecapSummary | null> {
        return this.requestPushRecaps<PushRecapSummary | null>( 'push-recaps:get', { id: id } );
    }










    /**
     * Sends a request to the recap store and matches the reply by request id, so overlapping
     * requests are not mixed up.
     *
     * @param channel The IPC channel to ask.
     * @param request The request body.
     * @param request.id The recap id, when the request is about one recap.
     */
    private requestPushRecaps<T>( channel: string, request: { id?: string } ): Observable<T> {
        return new Observable<T>( ( observer: Observer<T> ) => {

            const requestId = ++this._pushRecapRequestId;
            this._pushRecapReplies.set( requestId, ( data: T ) => {
                this._pushRecapReplies.delete( requestId );
                observer.next( data );
                observer.complete();
            } );
            this.bridge.ipc.send( channel, Object.assign( { requestId: requestId }, request ) );

            return () => this._pushRecapReplies.delete( requestId );

        } );
    }










    /**
     * Opens the Push Recap pop-up, for the last kill in a character's log or for a saved fight.
     *
     * @param logFilePath The log file to read.
     * @param characterName The character the log belongs to.
     * @param serverName The character's server.
     * @param recap The saved summary to show as a snapshot, instead of reading the log.
     * @param saved True when the snapshot is one of the saved recaps.
     */
    public showPushRecap(
        logFilePath: string,
        characterName: string,
        serverName: string,
        recap?: PushRecapSummary,
        saved?: boolean,
    ): void {
        const message = new IpcMessage( {
            logFilePath: logFilePath,
            characterName: characterName,
            serverName: serverName,
            recap: recap,
            saved: saved,
        } );
        this.bridge.ipc.send( 'window:push-recap', message );
    }










    /**
     * Keeps a recap in the Push tab, for a fight found by a log scan.
     *
     * @param recap The recap to keep.
     */
    public savePushRecap( recap: PushRecapSummary ): void {
        this.bridge.ipc.send( 'push-recaps:save', recap );
    }










    /**
     * Emits while a log scan runs, so the Push tab can show how far it is.
     */
    public onPushScanProgress(): Observable<PushScanProgress> {
        return this._pushScanProgress.asObservable();
    }










    /**
     * Emits once when a log scan ends, whether it finished, stopped or failed.
     */
    public onPushScanDone(): Observable<PushScanStatus> {
        return this._pushScanDone.asObservable();
    }










    /**
     * Asks the main process to scan a character's log for boss kills.
     *
     * @param characterId The character whose log is scanned.
     * @param minDamage The smallest damage taken that a listed fight has.
     * @param useLogFile True to scan the log file that was picked, not a character's log.
     */
    public startPushScan(
        characterId: string | null, minDamage: number, useLogFile: boolean
    ): Observable<{ started: boolean, message: string }> {
        const request = { characterId: characterId ?? undefined, minDamage: minDamage, useLogFile: useLogFile };
        return this.requestPushScan<{ started: boolean, message: string }>( 'push-scan:start', request );
    }










    /**
     * Opens the file dialog of the main process to pick a log file to scan.  The main process keeps
     * the path, so the window can only ask to scan the file it picked.
     */
    public pickPushScanFile(): Observable<PushScanPickedFile> {
        return this.requestPushScan<PushScanPickedFile>( 'push-scan:pick-file', {} );
    }










    /**
     * Asks the main process to stop the running scan.
     */
    public cancelPushScan(): void {
        this.bridge.ipc.send( 'push-scan:cancel', null );
    }










    /**
     * Fetches the state of the scan, for a tab that opened while a scan was running.
     */
    public getPushScanStatus(): Observable<PushScanStatus> {
        return this.requestPushScan<PushScanStatus>( 'push-scan:status', {} );
    }










    /**
     * Fetches the fights the last scan found, without their per-player detail.
     */
    public getPushScanResults(): Observable<PushRecapSummary[]> {
        return this.requestPushScan<PushRecapSummary[]>( 'push-scan:results', {} );
    }










    /**
     * Fetches one scanned fight with its per-player detail.
     *
     * @param id The scanned fight id.
     */
    public getPushScanResult( id: string ): Observable<PushRecapSummary | null> {
        return this.requestPushScan<PushRecapSummary | null>( 'push-scan:get', { id: id } );
    }










    /**
     * Sends a request to the scan service and waits for the reply that carries the same request id.
     *
     * @param channel The ipc channel of the request.
     * @param request The request body.
     * @param request.id The scanned fight to fetch, for a request of one fight.
     * @param request.characterId The character to scan, for a request to start a scan.
     * @param request.minDamage The smallest damage taken that a listed fight has, to start a scan.
     * @param request.useLogFile True to scan the picked log file, to start a scan.
     */
    private requestPushScan<T>(
        channel: string, request: { id?: string, characterId?: string, minDamage?: number, useLogFile?: boolean }
    ): Observable<T> {
        return new Observable<T>( ( observer: Observer<T> ) => {

            const requestId = ++this._pushScanRequestId;
            this._pushScanReplies.set( requestId, ( data: T ) => {
                this._pushScanReplies.delete( requestId );
                observer.next( data );
                observer.complete();
            } );
            this.bridge.ipc.send( channel, Object.assign( { requestId: requestId }, request ) );

            return () => this._pushScanReplies.delete( requestId );

        } );
    }










    /**
     * Deletes one saved recap.
     *
     * @param id The recap id.
     */
    public deletePushRecap( id: string ): void {
        this.bridge.ipc.send( 'push-recaps:delete', id );
    }










    /**
     * Hides or shows the landing message of a proc in the Push tab and the pop-up.
     *
     * @param text The landing message.
     * @param hidden True to hide the message, false to show it again.
     */
    public setPushProcHidden( text: string, hidden: boolean ): void {
        this.bridge.ipc.send( 'push-recaps:hidden:set', { text: text, hidden: hidden } );
    }










    /**
     * Saves the damage sliders and table sorts of the Push tab.
     *
     * @param view The view to remember.
     */
    public setPushTabView( view: PushTabView ): void {
        this.bridge.ipc.send( 'push-recaps:view:set', view );
    }










    /**
     * Shows every hidden landing message again.
     */
    public clearHiddenPushProcTexts(): void {
        this.bridge.ipc.send( 'push-recaps:hidden:set', { clear: true } );
    }










    /**
     * Deletes every saved recap.
     */
    public clearPushRecaps(): void {
        this.bridge.ipc.send( 'push-recaps:clear', null );
    }

    public getDeathRecapPreferences(): Observable<DeathRecapPreferences> {
        let obs: Observable<DeathRecapPreferences> = new Observable<DeathRecapPreferences>( ( observer: Observer<DeathRecapPreferences> ) => {
            
            this.bridge.ipc.once( 'settings:get:deathRecap', ( e, model: DeathRecapPreferences ) => {
                this.ngZone.run( () => {
                    observer.next( model );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'settings:get:deathRecap', null );

        } );

        return obs;
    }

    /**
     * Returns the successful and exception parse history.
     * @returns 
     */
    public getParseHistory(): Observable<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }> {
        let obs: Observable<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }> = new Observable<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }>( ( observer: Observer<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }> ) => {
            
            this.bridge.ipc.invoke<{ successful: TriggerParseHistoryModel[], exceptions: TriggerParseHistoryModel[] }>( 'trigger:get:history:all', null )
                .then( model => {
                    this.ngZone.run( () => {
                        model.successful = model.successful.map( x => {
                            const m = Object.assign( new TriggerParseHistoryModel(), x );
                            m.timestamp = new Date( x.timestamp );
                            return m;
                        } );
                        model.exceptions = model.exceptions.map( x => {
                            const m = Object.assign( new TriggerParseHistoryModel(), x );
                            m.timestamp = new Date( x.timestamp );
                            return m;
                        } );

                        observer.next( model );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public getConsoleData(): Observable<ConsoleData> {
        let obs: Observable<ConsoleData> = new Observable<ConsoleData>( ( observer: Observer<ConsoleData> ) => {
            let data: ConsoleData = {
                successful: [],
                failed: [],
                consoleMessages: [],
                consoleProgress: [],
            };

            data.successful = this._successfulParses.slice();
            data.failed = this._failedParses.slice();
            data.consoleMessages = this._consoleMessages.slice();
            data.consoleProgress = this._consoleProgress.slice();

            observer.next( data );
            observer.complete();
        } );

        return obs;
    }

    public clearChatRoomServerLogData(): void {
        this._serverLogData = [];
    }

    public getChatRoomServerLogData(): Observable<ServerConsoleMessage[]> {
        let obs: Observable<ServerConsoleMessage[]> = new Observable<ServerConsoleMessage[]>( ( observer: Observer<ServerConsoleMessage[]> ) => {
            observer.next( this._serverLogData );
            observer.complete();
        } );

        return obs;
    }

    /**
     * Returns the successful and exception parse history for a specific trigger.
     * 
     * @param triggerId The trigger id to get the history for.
     */
    public getTriggerParseHistory( triggerId: string ): Observable<{ successful: TriggerParseHistoryModel[], failed: TriggerParseHistoryModel[] }> {
        let obs: Observable<{ successful: TriggerParseHistoryModel[], failed: TriggerParseHistoryModel[] }> = new Observable<{ successful: TriggerParseHistoryModel[], failed: TriggerParseHistoryModel[] }>( ( observer: Observer<{ successful: TriggerParseHistoryModel[], failed: TriggerParseHistoryModel[] }> ) => {
            
            this.bridge.ipc.invoke<{ successful: TriggerParseHistoryModel[], failed: TriggerParseHistoryModel[] }>( 'trigger:get:history', triggerId )
                .then( model => {
                    this.ngZone.run( () => {
                        model.successful = model.successful.map( x => {
                            const m = Object.assign( new TriggerParseHistoryModel(), x );
                            m.timestamp = new Date( x.timestamp );
                            return m;
                        } );
                        model.failed = model.failed.map( x => {
                            const m = Object.assign( new TriggerParseHistoryModel(), x );
                            m.timestamp = new Date( x.timestamp );
                            return m;
                        } );

                        observer.next( model );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

    public migrateFctCombatGroups(): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
                
            this.bridge.ipc.once( 'overlay:migrate-fct', ( e, success: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( success );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:migrate-fct', undefined );

        } );

        return obs;
    }

    public initializeFctCombatGroups( options: { fctOutId?: string, fctInId?: string } | undefined = undefined ): Observable<boolean> {
        let obs: Observable<boolean> = new Observable<boolean>( ( observer: Observer<boolean> ) => {
                    
            this.bridge.ipc.once( 'overlay:initialize-fct', ( e, success: boolean ) => {
                this.ngZone.run( () => {
                    observer.next( success );
                    observer.complete();

                    // Let observers know that the combat groups are initialized.
                    this.onCombatGroupsInitialized.next();
                } );
            } );
            this.bridge.ipc.send( 'overlay:initialize-fct', options );

        } );

        return obs;
    }
    
    /**
     * Installs the given overlays, allowing the user to make copies of each 
     * overlay or to map existing overlays to the new overlays.
     * 
     * @returns Returns an object that contains all overlay windows and the overlay window id map.
     * 
     * @param overlays The overlays to install.
     */
    installOverlays( overlays: OverlayWindowModel[], packagePrimaryDisplaySize: Electron.Size ): Observable<OverlayWindowModel[]> {
        let obs: Observable<OverlayWindowModel[]> = new Observable<OverlayWindowModel[]>( ( observer: Observer<OverlayWindowModel[]> ) => {
                    
            this.bridge.ipc.once( 'overlay:install-overlays', ( e, data: OverlayWindowModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( data );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:install-overlays', { overlays: overlays, packagePrimaryDisplaySize: packagePrimaryDisplaySize } );

        } );

        return obs;
    }

    /**
     * Deletes all existing combat groups and installs the given list of combat groups.
     * 
     * @param fctGroups The list of combat groups to install.
     */
    installCombatGroups( fctGroups: FctCombatGroup[] ): Observable<FctCombatGroup[]> {
        let obs: Observable<FctCombatGroup[]> = new Observable<FctCombatGroup[]>( ( observer: Observer<FctCombatGroup[]> ) => {
                    
            this.bridge.ipc.once( 'overlay:install-combat-groups', ( e, data: FctCombatGroup[] ) => {
                this.ngZone.run( () => {
                    observer.next( data );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'overlay:install-combat-groups', fctGroups );

        } );

        return obs;
    }

    public getCombatDatabases(): Observable<ServerCombatModel[]> {
        let obs: Observable<ServerCombatModel[]> = new Observable<ServerCombatModel[]>( ( observer: Observer<ServerCombatModel[]> ) => {
                
            this.bridge.ipc.once( 'combat-database:get-all', ( e, data: ServerCombatModel[] ) => {
                this.ngZone.run( () => {
                    observer.next( data );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'combat-database:get-all', undefined );

        } );

        return obs;
    }

    public getServerList(): Observable<string[]> {
        let obs: Observable<string[]> = new Observable<string[]>( ( observer: Observer<string[]> ) => {
                
            this.bridge.ipc.once( 'combat-database:get-server-names', ( e, data: string[] ) => {
                this.ngZone.run( () => {
                    observer.next( data );
                    observer.complete();
                } );
            } );
            this.bridge.ipc.send( 'combat-database:get-server-names', undefined );

        } );

        return obs;
    }

    public getTriggerFullName( triggerId: string ): Observable<string> {
        let obs: Observable<string> = new Observable<string>( ( observer: Observer<string> ) => {
                
            this.bridge.ipc.invoke<string>( 'trigger:get:full-name', triggerId )
                .then( data => {
                    this.ngZone.run( () => {
                        observer.next( data );
                        observer.complete();
                    } );
                } )
                .catch( error => this.ngZone.run( () => observer.error( error ) ) );

        } );

        return obs;
    }

}
