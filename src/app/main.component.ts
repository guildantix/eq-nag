import { Component, ViewChild, ElementRef, OnInit, HostListener } from '@angular/core';
import * as _ from 'lodash-es';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabChangeEvent } from '@angular/material/tabs';
import { IpcService } from './ipc.service';
import { DkpEntryModel, OverlayWindowModel, FocusEffectSettings, StylePropertiesModel, FctStylesModel, QuickShareMetaModel, QuickShareFileModel, TriggerPackageMetaModel, VersionNumber, AuthorModel, SettingsKeys, ShareInstallResult } from './core.model';
import { DialogService } from './dialogs/dialog.service';
import { customAlphabet } from 'nanoid';
import { SetupService } from './setup/setup.service';
import { CharactersListComponent } from './characters-list/characters-list.component';
import { TriggerLibraryService } from './windows/trigger-library.service';
import { forkJoin, Observable, of, timer } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ColoredString } from './dialogs/dialog.model';
import { SettingsComponent } from './settings/settings-component/settings.component';
import { QuickShareService } from './core/quick-share.service';
import { ShareFileService } from './core/share-file.service';
import { TriggersComponent } from './triggers/triggers.component';
import { JoinChatRoomDialogResult } from './dialogs/join-chat-room-dialog/join-chat-room-dialog.component';
import { buildFileIdMap, buildSkippedSoundItems, findSoundTotalProblem, getSkippedSounds, remapAudioFileIds, toSkippedSound } from './utilities/package-file-ids';
import { ShareInstallReportService } from './dialogs/share-install-report-dialog/share-install-report.service';

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const nanoid = customAlphabet( alphabet, 16 );
const updateIntervalDuration = 5 * 60 * 1000;

@Component( {
    selector: 'app-main',
    templateUrl: 'main.component.html',
    styleUrls: [ 'main.component.scss', 'core.scss' ]
} )
export class MainComponent implements OnInit {

    public msg: string;
    public dkpEntries: DkpEntryModel[] = [];
    public logFile: string = 'Not Selected';
    public showConsole: boolean = true;
    public showPushTab: boolean = false;
    public enableFct: boolean = false;
    public showCriticalsInline: boolean = false;
    public overlays: OverlayWindowModel[] = [];
    public damageDealtOverlayId: string;
    public damageTakenOverlayId: string;
    public focusEffectSettings: FocusEffectSettings = new FocusEffectSettings();
    public isDev: boolean = false;
    public _testDealtOverlayId: string = 'wT8389KxT5zlsaiE';
    public _testTakenOverlayId: string = 'wT8389KxT5zlsaiE';
    public _testId: number;
    public _testIndex: number = 0;
    public _testdata = [
        '[Sat Mar 14 13:45:08 2020] You hit an ikaav binder pet for 12827 points of physical damage by Ferocious Kick X.',
        '[Sat Mar 14 13:46:08 2020] You kick an ikaav binder pet for 1299 points of damage. (Riposte Strikethrough)',
        '[Sat Mar 14 13:47:08 2020] You crush a kyv hunter for 5361 points of damage. (Riposte)',
        '[Sat Mar 14 13:48:08 2020] You slash an aneuk fleshthreader for 10742 points of damage.',
        '[Sat Mar 14 13:49:08 2020] You slash a kyv hunter for 29027 points of damage. (Lucky Critical)',
    ];
    public movingFolderSource: string = null;
    public setupCompleted: boolean = true;

    public combatType: string = 'DmgOut';
    public fctStyles: FctStylesModel = null;

    public connected: boolean = false;
    public transmitPercent: number | null = null;
    public transmitLabel: string | null = null;
    public archivePercent: number |  null = null;
    public archiveLabel: string = null;
    public closeAfterArchive: boolean = false;
    public showingUpdateConfirmation: boolean = false;
    public dropActive: boolean = false;
    /** True while the main window is maximized. Selects the icon of the maximize button. */
    public isMaximized: boolean = false;
    private _dragDepth: number = 0;

    /**
     * The package versions whose update was skipped because their sounds are too big, by package
     * id.  The 5 minute update check leaves a package alone until the library has a newer version,
     * so the same files are not downloaded and the same error is not shown every time.
     */
    private readonly skippedPackageVersions: Record<string, string> = {};

    @ViewChild( 'fileSelector' ) private fileSelector: ElementRef<HTMLInputElement>;
    @ViewChild( 'characterList', { static: true } ) private characterList: CharactersListComponent;
    @ViewChild( 'settingsPanel', { static: true } ) private settingsPanel: SettingsComponent;
    @ViewChild( 'triggersList', { static: true } ) private triggersList: TriggersComponent;

    public get fctOverlays(): OverlayWindowModel[] {
        return this.overlays.filter( f => f.overlayType === 'FCT' );
    }

    constructor(
        private readonly snackBar: MatSnackBar,
        private readonly ipcService: IpcService,
        private readonly dialogService: DialogService,
        private readonly setupService: SetupService,
        private readonly libraryService: TriggerLibraryService,
        private readonly quickShareService: QuickShareService,
        private readonly shareFileService: ShareFileService,
        private readonly shareInstallReportService: ShareInstallReportService,
    ) {
    }










    /**
     * Returns true if the drag event carries files.
     *
     * @param event The drag event.
     */
    private isFileDrag( event: DragEvent ): boolean {
        return Array.from( event.dataTransfer?.types ?? [] ).includes( 'Files' );
    }










    /**
     * Shows the drop overlay when files are dragged over the window.
     *
     * @param event The drag event.
     */
    @HostListener( 'window:dragenter', [ '$event' ] )
    onDragEnter( event: DragEvent ): void {
        if ( this.isFileDrag( event ) ) {
            event.preventDefault();
            this._dragDepth++;
            this.dropActive = true;
        }
    }










    /**
     * Allows files to be dropped on the window.
     *
     * @param event The drag event.
     */
    @HostListener( 'window:dragover', [ '$event' ] )
    onDragOver( event: DragEvent ): void {
        if ( this.isFileDrag( event ) ) {
            event.preventDefault();
        }
    }










    /**
     * Hides the drop overlay once the dragged files leave the window.
     *
     * @param event The drag event.
     */
    @HostListener( 'window:dragleave', [ '$event' ] )
    onDragLeave( event: DragEvent ): void {
        if ( this.isFileDrag( event ) ) {
            this._dragDepth = Math.max( 0, this._dragDepth - 1 );
            if ( this._dragDepth === 0 ) {
                this.dropActive = false;
            }
        }
    }










    /**
     * Queues an import for each dropped file.
     *
     * @param event The drag event.
     */
    @HostListener( 'window:drop', [ '$event' ] )
    onDrop( event: DragEvent ): void {
        if ( this.isFileDrag( event ) ) {
            event.preventDefault();
            this._dragDepth = 0;
            this.dropActive = false;

            const paths = Array.from( event.dataTransfer.files )
                .map( file => window.api.getPathForFile( file ) )
                .filter( filePath => !!filePath );

            paths.forEach( filePath => this.shareFileService.importFromPath( filePath ) );
        }
    }










    ngOnInit(): void {

        this.ipcService.getIsMaximized().subscribe( isMaximized => this.isMaximized = isMaximized );
        this.ipcService.onMaximizedChanged().subscribe( isMaximized => this.isMaximized = isMaximized );

        this.ipcService.getPushRecapPreferences().subscribe( prefs => this.showPushTab = prefs?.showTab === true );
        this.ipcService.onPushRecapPreferencesChanged().subscribe( prefs => this.showPushTab = prefs?.showTab === true );

        this.ipcService.updateAvailable().subscribe( updateInfo => {
            
            if ( this.showingUpdateConfirmation ) {
                // If the update confirmation is already showing, then ignore this event.
                return;
            }

            this.ipcService.logInfo( `captured update info; ${JSON.stringify( updateInfo ?? {} )}` );
            let msg = `Update ${updateInfo.version} is available.  Would you like to install the update now?`;
            this.dialogService.showAskDialog(
                'Install Update?', msg, 'Click "Yes" to close Nag and install the update.', 'Click "No" to close this dialog and wait until Nag restarts to install the update.',
                confirmed => {
                    if ( confirmed ) {
                        this.ipcService.quitAndInstallUpdate();
                    } else {
                        this.ipcService.stopUpdateCheck();
                    }

                    this.showingUpdateConfirmation = false;
                } );
            
            this.showingUpdateConfirmation = true;
        } );
        
        this.ipcService.getSetupCompleted().subscribe( completed => {
            this.setupCompleted = completed;
            if ( !completed ) {
                this.runSetupWizard();
            }
        } );

        this.ipcService.tickReceived().subscribe( data => {
            
            this.dkpEntries = data.dkpEntries;
            this.logFile = data.logFile;
            this.overlays = data.overlays;
            this.enableFct = data.enableFct;
            this.showCriticalsInline = data.fctShowCriticalsInline;
            this.damageDealtOverlayId = data.damageDealtOverlayId;
            this.damageTakenOverlayId = data.damageReceivedOverlayId;
            this.fctStyles = data.fctStyles;
            
            this.ipcService.getSetupCompleted().subscribe( completed => this.setupCompleted = completed );

        } );

        this.ipcService.logFileChanged().subscribe( data => this.logFile = data );
        this.ipcService.consoleLogRequested().subscribe( data => console.log( 'from main', data ) );
        this.ipcService.getAppIsDev().subscribe( isDev => this.isDev = isDev );
        
        this.checkForTriggerUpdates();

        // Subscribed before the ready signal, since the main process sends a pending path as
        // soon as it sees it.
        this.ipcService.shareFilePathReceived().subscribe( filePath => this.shareFileService.importFromPath( filePath ) );

        this.ipcService.mainWindowAngularReady();

        this.ipcService.quickShareCaptured().subscribe( quickShareId => {

            this.ipcService.getAuthor().subscribe( author => {
            
                let observables = [
                    this.quickShareService.isAuthorOfQuickShare( author?.authorId, quickShareId ),
                    this.quickShareService.getQuickShare( quickShareId ),
                    this.quickShareService.getQuickShareFiles( quickShareId ),
                ];
    
                forkJoin( observables )
                    .subscribe( ( [ isAuthor, quickShare, files ]: [ boolean, QuickShareMetaModel[], QuickShareFileModel[] ] ) => {
                        if ( !isAuthor ) {
                            this.dialogService.showReceiveQuickShareDialog( quickShare, files ).subscribe( imported => {
                                if ( imported ) {
                                    this.ipcService.requestTick();
                                }
                            } );
                        }
                    } );
                
            } );
            
        } );

        this.ipcService.quickSharePackageCaptured().subscribe( packageId => {

            // Start by grabbing all installed packages and checking if the package has already been installed.
            this.ipcService.getInstalledPackages().subscribe( installedPkgs => {
                let exists = installedPkgs.findIndex( f => f.packageId === packageId ) > -1;

                if ( !exists ) {

                    // If the package is new, then ask the user if the would like to have it installed.
                    this.libraryService.getPackage( packageId ).subscribe( pkg => {
                        this.dialogService.showConfirmDialog(
                            [ `${pkg[ 0 ].name}`, 'Would you like to install this package?' ],
                            'Click "Yes" to install this new package.',
                            'Click "No" to close this window without installing the new package.',
                            confirmed => {
                                
                                if ( confirmed ) {

                                    // If the user agrees, then install the package.
                                    this.triggersList.installTriggerPackage( packageId );

                                }

                            } );
                    } );

                }
            } );

        } );

        this.ipcService.orphanedTriggersFound().subscribe( found => {
            if ( found ) {
                this.dialogService
                    .showWarningDialog(
                        'Orphaned Triggers', [
                        'Triggers were found that do not have a parent folder, or the parent folder has been deleted.',
                        'These triggers have been moved to the "Orphaned Triggers" folder.',
                        'The way folders are deleted has been changed.',
                        new ColoredString( 'Now, when deleting a folder, all sub-folders and all triggers in the hierarchy will be ~~**deleted**~~.', '#f44336' )
                    ] );
            }
        } );

        this.ipcService.missingPackageOverlayFound().subscribe( packageOverlay => {
            this.dialogService.showMapPackageOverlayDialog( packageOverlay ).subscribe( overlay => {
                if ( overlay ) {
                    this.ipcService.packageOverlayMapped( packageOverlay.overlayId, overlay.overlayId );
                } else {
                    // The main process answers the cancel, so the install does not wait for ever.
                    this.ipcService.packageOverlayCancelled( packageOverlay.overlayId );
                    this.dialogService.showWarningDialog( 'Package Install Cancelled', [ 'No overlay selected.', 'The package has not been installed!' ] );
                }
            } );
        } );

        this.ipcService.getAppVersion().subscribe( currentVersion => {
            this.ipcService.getLastUpdateNotesViewed().subscribe( updateNotesVersion => {

                if ( updateNotesVersion == null ) {
                    // If the version seen is null, show the update notes.
                    this.showLatestUpdateNotes();
                    return;
                }
                let versionCurrent = new VersionNumber( currentVersion );
                if ( versionCurrent.prerelease ) {
                    // Test builds have no release notes on GitHub.
                    return;
                }
                let versionNotesLastSeen = new VersionNumber( updateNotesVersion );

                if ( VersionNumber.CompareVersions( versionNotesLastSeen, versionCurrent ) === -1 ) {
                    // If the version seen is less than version latest, show the update notes.
                    this.showLatestUpdateNotes( currentVersion );
                }
            } );
        } );

        this.ipcService.onBackupProgress().subscribe( progress => {
            
            this.archiveLabel = progress.label;
            this.archivePercent = progress.completePercent;

            if ( progress.completePercent >= 1 ) {
                setTimeout( () => {
                    this.archiveLabel = null;
                    this.archivePercent = null;

                    if ( this.closeAfterArchive ) {
                        this.quitApp();
                    }
                }, 2500 );
            }
        } );

        this.ipcService.onQuitFalure().subscribe( data => {
            if ( data.code === 'backup' ) {
                this.dialogService.showQuestionDialog( 'Archive in Progress',
                    [ 'There is an archive in progress', 'Ending the application may corrupt your archive file.' ],
                    [
                        {
                            question: [ 'Wait for the archive process to complete.' ],
                            buttonText: 'Close after Archiving',
                            action: () => {
                                if ( this.archivePercent > 0 ) {
                                    this.closeAfterArchive = true;
                                } else {
                                    this.quitApp();
                                }
                            },
                            cssClass: 'color-green',
                        },
                        // TODO: Add option to safely interrupt the archive process.
                        // {
                        //     question: [ 'Close Nag after the current file is archived.', 'If there are multiple files queued for archive, or a file is in the middle of archiving, those will be interrupted.', 'This will still leave the archive valid.' ],
                        //     buttonText: 'Safely Close Now',
                        //     action: () => {
                        //         if ( this.archivePercent > 0 ) {
                        //             this.closeAfterArchive = true;
                        //         } else {
                        //             this.quitApp();
                        //         }
                        //     },
                        //     cssClass: '',
                        // },
                        {
                            question: [ 'Close Nag immediately, without waiting to stop the archive process.', new ColoredString( 'This ~~may~~ corrupt your archive file.', '#f0c669', true ) ],
                            buttonText: 'Close Immediately',
                            action: () => this.quitApp( true ),
                            cssClass: 'color-orange',
                        },
                    ],
                    true
                );
            }
        } );

        this.ipcService.onChatRoomConnected().subscribe( () => this.connected = true );
        this.ipcService.onChatRoomDisconnected().subscribe( reason => {
            this.connected = false;
            this.dialogService.showCustomNotificationDialog( 'Disconnected', [ 'You have been disconnected from the server.', `Reason: ${reason}` ], 'public_off' );
        } );

        window.setTimeout( () => {
            // TODO: I don't think this is functionally doing anything.
            this.ipcService.mainWindowLoaded();
        }, 60 * 1000 );

        // Handles the chat room link received event.
        this.ipcService.onReceivedChatRoomLink().subscribe( linkArgs => {
            this.dialogService.showJoinChatRoomDialog( linkArgs.server, linkArgs.player ).subscribe( result => {

                if ( result === JoinChatRoomDialogResult.Trust ) {
                    // If the user trusts the player, add them to the trusted list.
                    this.ipcService.getSetting<Record<string, string[]>>( SettingsKeys.serverTrustedPlayers, false ).subscribe( trustedPlayers => {
                        if ( !trustedPlayers ) {
                            trustedPlayers = {};
                        }

                        if ( !trustedPlayers[ linkArgs.server ] ) {
                            trustedPlayers[ linkArgs.server ] = [];
                        }

                        if ( trustedPlayers[ linkArgs.server ].indexOf( linkArgs.player ) === -1 ) {
                            trustedPlayers[ linkArgs.server ].push( linkArgs.player );
                        }

                        this.ipcService.updateSetting( SettingsKeys.serverTrustedPlayers, trustedPlayers );
                    } );
                }

                if ( result === JoinChatRoomDialogResult.Block ) {
                    // If the user blocks the player, add them to the blocked list.
                    this.ipcService.getSetting<Record<string, string[]>>( SettingsKeys.serverBlockedPlayers, false ).subscribe( blockedPlayers => {
                        if ( !blockedPlayers ) {
                            blockedPlayers = {};
                        }

                        if ( !blockedPlayers[ linkArgs.server ] ) {
                            blockedPlayers[ linkArgs.server ] = [];
                        }

                        if ( blockedPlayers[ linkArgs.server ].indexOf( linkArgs.player ) === -1 ) {
                            blockedPlayers[ linkArgs.server ].push( linkArgs.player );
                        }

                        this.ipcService.updateSetting( SettingsKeys.serverBlockedPlayers, blockedPlayers );
                    } );
                }

                if ( result === JoinChatRoomDialogResult.Trust || result === JoinChatRoomDialogResult.Join ) {
                    // If the user trusts or joins the player, then join the chat room.
                    this.ipcService.joinChatRoom( linkArgs.link );
                }
            } );
        } );

    }










    /**
     * Loads the latest update notes window.
     */
    public showLatestUpdateNotes( version: string | undefined = undefined ) {
        this.ipcService.showUpdateNotesWindow( version ? `v${version}` : undefined );
    }










    /**
     * Checks for trigger updates.
     */
    checkForTriggerUpdates() {
        this.ipcService.getInstalledPackages().subscribe( installedPackages => {
            if ( installedPackages?.length > 0 ) {
                let ids = installedPackages.map( f => f.packageId );

                this.libraryService.getLatestVersionInfo( ids ).subscribe( infos => {
                    let packagesWithUpdates: string[] = [];
                    const latestVersionIds: Record<string, string> = {};

                    // Check each package for udpates.
                    infos?.forEach( latestInfo => {
                        let currentInfo = installedPackages.find( f => f.packageId === latestInfo.TriggerPackageId );
                        latestVersionIds[ latestInfo.TriggerPackageId ] = latestInfo.CurrentVersionId;
                        if ( currentInfo.versionId !== latestInfo.CurrentVersionId
                            && this.skippedPackageVersions[ currentInfo.packageId ] !== latestInfo.CurrentVersionId ) {
                            packagesWithUpdates.push( currentInfo.packageId );
                        }
                    } );

                    if ( packagesWithUpdates?.length > 0 ) {
                        
                        const sb = this.snackBar.open( `There are updates to ${packagesWithUpdates.length} trigger package(s).  Installing updates in the background.`, 'dismiss', { duration: 5000 } );

                        this.libraryService
                            .getPackage( packagesWithUpdates )
                            .subscribe( packages => {
                                let installedCount = 0;
                                const updateResults: ShareInstallResult[] = [];
                                let failedCount = 0;

                                const installNext = ( installResult?: ShareInstallResult, packageName?: string ) => {
                                    installedCount += 1;
                                    if ( installResult ) {
                                        // Several packages are reported together, so each item
                                        // names its package.
                                        installResult.items.forEach( item => item.folderPath = [ packageName, item.folderPath ].filter( part => part ).join( ' / ' ) );
                                        updateResults.push( installResult );
                                    }
                                    if ( installedCount < packages?.length ) {
                                        installPackage( packages[ installedCount ] );
                                    } else {
                                        sb?.dismiss();
                                        if ( failedCount === 0 ) {
                                            const total = ShareInstallResult.combine( updateResults );
                                            const reportName = packages.length === 1 ? packages[ 0 ].name : `${packages.length} package updates`;

                                            this.shareInstallReportService.showOutcome( reportName, total, 'All updates installed successfully!', 5000 );
                                        }
                                        this.ipcService.requestTick();
                                        window.setTimeout( () => this.checkForTriggerUpdates(), updateIntervalDuration );
                                    }
                                };

                                const installPackage = ( pkg: TriggerPackageMetaModel ) => {
                                    this.libraryService
                                        .getPackageFiles( pkg.triggerPackageId )
                                        .subscribe( packageFiles => {

                                            // A package whose sounds are too big in total is left
                                            // out, and later checks skip this version of it.
                                            const sizeProblem = findSoundTotalProblem( packageFiles );
                                            if ( sizeProblem ) {
                                                const skippedId = pkg.triggerPackageId;
                                                this.skippedPackageVersions[ skippedId ] = latestVersionIds[ skippedId ];
                                                console.error( `Package update skipped. ${sizeProblem}` );
                                                failedCount += 1;
                                                this.snackBar.open( `${sizeProblem} The package update was not installed.`, 'dismiss', { duration: 10000 } );
                                                installNext();
                                                return;
                                            }

                                            // Adding a timer makes the following easier and I'm
                                            // being lazy today.
                                            const importTasks: Observable<any>[] = [ timer( 1 ) ];

                                            // Files already stored locally with identical
                                            // contents are reused; a different local file is
                                            // never replaced.  A sound that can't be saved is
                                            // skipped, so the rest of the package still installs.
                                            packageFiles?.forEach( file => {
                                                const skipOnError = catchError( error => of( toSkippedSound( file, error ) ) );
                                                importTasks.push( this.ipcService.importPackageFile( file ).pipe( skipOnError ) );
                                            } );

                                            forkJoin( importTasks ).subscribe( results => {
                                                // Files that collided with a different local
                                                // file were stored under new ids.  Skipped files
                                                // are removed from the actions that use them.
                                                const fileIdMap = buildFileIdMap( packageFiles, results.slice( 1 ) );

                                                // The users of a skipped sound are found before the
                                                // remap clears its id from them.
                                                const soundItems = buildSkippedSoundItems(
                                                    getSkippedSounds( results.slice( 1 ) ), pkg.model?.triggers
                                                );
                                                remapAudioFileIds( pkg.model?.triggers, fileIdMap );

                                                // Missing package overlays are caught in the
                                                // main component's ngInit event.
                                                // A cancel ends the install with no result.
                                                // The next package must still start.
                                                let hasInstallResult = false;
                                                this.ipcService.installTriggerPackage( pkg ).subscribe( {
                                                    next: installResult => {
                                                        hasInstallResult = true;
                                                        ShareInstallResult.addSoundItems( installResult, soundItems );
                                                        installNext( installResult, pkg.name );
                                                    },
                                                    error: error => {
                                                        console.error( 'Could not install a package update.', error );
                                                        failedCount += 1;
                                                        this.snackBar.open( 'Install failed. Try again.', 'dismiss', { duration: 10000 } );
                                                        installNext();
                                                    },
                                                    complete: () => {
                                                        if ( !hasInstallResult ) {
                                                            // The player cancelled the overlay
                                                            // choice. Later checks skip this
                                                            // version, so the question does not
                                                            // come back every few minutes. The
                                                            // next start of Nag asks again.
                                                            const cancelledId = pkg.triggerPackageId;
                                                            this.skippedPackageVersions[ cancelledId ] = latestVersionIds[ cancelledId ];
                                                            failedCount += 1;
                                                            installNext();
                                                        }
                                                    },
                                                } );
                                            }, error => {
                                                // Move on to the next package, so the checks
                                                // keep going.
                                                console.error( 'Could not save a sound from a package update.', error );
                                                failedCount += 1;
                                                this.snackBar.open( 'A sound from this package update could not be saved, so it was not installed.', 'dismiss', { duration: 10000 } );
                                                installNext();
                                            } );
                                            
                                        } );
                                }

                                // Let's kick-off the first update.
                                installPackage( packages[ installedCount ] );

                            } );
                        
                    } else {
                        window.setTimeout( () => this.checkForTriggerUpdates(), updateIntervalDuration );

                    }

                } );
            }
        } );
    }

    runSetupWizard() {
        this.setupService.showSetupWizard().subscribe( () => {
            this.characterList.loadCharacters();
            this.ipcService.requestTick();
        } );
    }

    removeEntry( entry: any ): void {
        this.ipcService.removeDkpAward( entry );
    }

    quitApp( forceQuit: boolean = false ): void {
        this.ipcService.quitApp( forceQuit === true ? true : false );
    }

    minimizeTaskbar(): void {
        this.ipcService.minimizeApp();
    }










    /**
     * Maximizes the main window, or restores it when it is already maximized.
     */
    toggleMaximize(): void {
        this.ipcService.toggleMaximizeApp();
    }

    sendToTray(): void {
        this.ipcService.sendToTray();
    }

    openModal() {
        this.fileSelector.nativeElement.click();
    }

    fileSelected( e: any ) {
        // TODO: This is not used any longer. Confirm and remove.
        const filePath: string = window.api.getPathForFile( this.fileSelector.nativeElement.files[ 0 ] );
        this.ipcService.updateLogFile( filePath );
    }










    /**
     * Hides the console panel off the first tab and reloads Settings when it opens.
     * The tab is matched by its label rather than its index so it keeps working if the
     * tab order changes.
     *
     * @param event The tab change event.
     */
    onChangeTabs( event: MatTabChangeEvent ): void {
        const isSettingsTab = event.tab.textLabel === 'Settings';

        this.showConsole = event.index === 0;
        this.settingsPanel.setActive( isSettingsTab );

        if ( isSettingsTab ) {
            this.settingsPanel.loadSettings();
        }
    }

    onEnableFctChange(): void {
        this.ipcService.updateEnableFct( this.enableFct );
    }

    onShowCriticalsInlineChange(): void {
        this.ipcService.updateEnableFctShowCriticalsInline( this.showCriticalsInline );
    }

    onChangeDealtFctOverylays(): void {
        this.ipcService.updateDamageDealtOverlayId( this.damageDealtOverlayId );
    }

    onChangeReceivedFctOverylays(): void {
        this.ipcService.updateDamageReceivedOverlayId( this.damageTakenOverlayId );
    }

    parseToBulkUpload(): void {
        let bulkUploadString: string = '';
        if ( this.dkpEntries ) {

            this.dkpEntries.forEach( item => {
                bulkUploadString += `${item.item};${item.dkp};${item.character} Gratss\r\n`;
            } );

            // Send the data to the clipboard
            this.ipcService.sendTextToClipboard( bulkUploadString.replace( /\r\n$/gi, '' ) );

            // Notify the user of success
            this.snackBar.open( 'Bulk data has been copied to your clipboard!', 'Dismiss', { duration: 5000 } );
        }
    }

    markAllDkpEntered(): void {
        this.ipcService.markDkpEntriesAsEntered( this.dkpEntries );
    }

    resetDkpLog(): void {
        this.ipcService.clearDkpLog();
    }

    public checkForUpdate() {
        // let v = new UpdateInfo
    }

    public updateFocusEffectSettings(): void {
        this.ipcService.updateFocusEffectSettings( this.focusEffectSettings );
    }

    public selectMoveSourceFolder( target: any ): void {
        this.movingFolderSource = target;
    }
    
    public styleChange( style: StylePropertiesModel ) {
        this.ipcService.saveFctStyles( this.fctStyles );
    }

    public showEasyWindow(): void {
        this.ipcService.showEasyWindow().subscribe();
    }

    public disconnectChatRoom(): void {
        this.ipcService.disconnectChatRoom();
    }

    public testFn(): void {
        // large file test: E:\\EverQuest\\Logs\\backup\\20220721\\eqlog_Halifor_rizlona.txt
        
        this.dialogService.showDeathRecapDialog();
        // this.ipcService.findPlayerCharacterDeaths( 'E:\\EverQuest\\Logs\\eqlog_Ryvn_rizlona.txt' ).subscribe( deaths => console.log( 'deaths', deaths ) );
        // this.ipcService.findPlayerCharacterDeaths( 'E:\\EverQuest\\Logs\\eqlog_Israphel_rizlona.txt' ).subscribe( deaths => console.log( 'deaths', deaths ) );
        // this.ipcService.findPlayerCharacterDeaths( 'E:\\EverQuest\\Logs\\eqlog_Eryndhel_rizlona.txt' ).subscribe( deaths => console.log( 'deaths', deaths ) );
        
        // let quickShareId = 'OVtf9VzRSjykb1xx';
        // let observables = [
        //     this.quickShareService.getQuickShare( quickShareId ),
        //     this.quickShareService.getQuickShareFiles( quickShareId ),
        // ];

        // forkJoin( observables )
        //     .subscribe( ( [ quickShare, files ]: [ QuickShareMetaModel[], QuickShareFileModel[] ] ) => {
        //         this.dialogService.showReceiveQuickShareDialog( quickShare, files ).subscribe( imported => {
        //             if ( imported ) {
        //                 // reload data.
        //             }
        //         } );
        //     } );
        
        // this.ipcService.simulateLogParse( 'E:\\everquest\\Logs\\Backup\\eqlog_Ryvn_mangler_20201024_204401.txt' );
        // let url: string = 'https://everquest.allakhazam.com/db/spell.html?spell=5423';
        // let charClass: string = 'NEC';

        // this.scraper.ScrapeAllakhazamSpell( 'https://everquest.allakhazam.com/db/spell.html?spell=5423', charClass ).subscribe( spell => console.log( 'spell', spell ) );
        // this.scraper.ScrapeAllakhazamSpell( 'https://everquest.allakhazam.com/db/spell.html?spell=2885', charClass ).subscribe( spell => console.log( 'spell', spell ) );

        // function reqListener() {
        //     let div = document.createElement( 'div' );
        //     div.style.display = 'none';
        //     div.id = 'testingDiv';
        //     document.body.appendChild( div );
        //     div.innerHTML = this.responseText;

        //     let model = {
        //         name: div.querySelector( 'meta[property="og:title"]' ).getAttribute( 'content' ),
        //         duration: 0,
        //         _duration: document.evaluate( "//strong[contains(., 'Duration:')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().nextSibling.nextSibling.textContent.trim(),
        //         class: document.evaluate( "//div[contains(@class, 'db-infobox')]/table/tbody/tr/td/strong[contains(., '" + charClass + "')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().textContent,
        //         level: +document.evaluate( "//div[contains(@class, 'db-infobox')]/table/tbody/tr/td/strong[contains(., '" + charClass + "')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().parentNode.nextSibling.textContent,
        //         castOnOther: document.evaluate("//blockquote[contains(., 'Cast on other')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().textContent.split('Cast on other: ')[1].split('Effect Fades: ')[0],
        //     };

        //     if ( model._duration.indexOf( 'ticks' ) > -1 ) {
        //         model.duration = parseFloat( model._duration ) * 6;
        //     } else {
        //         model.duration = parseFloat( model._duration ) * 10 * 6;
        //     }

        //     console.log( 'found', model );

        //     document.body.removeChild( div );
        //     div = null;
            
        //     // console.log( 'spell name', div.querySelector( 'meta[property="og:title"]' ).getAttribute( 'content' ) );
        //     // console.log( 'spell duration', document.evaluate( "//strong[contains(., 'Duration:')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().nextSibling.nextSibling );
        //     // let shadow = div.attachShadow( { mode: 'open' } );
        //     // shadow.innerHTML = this.responseText;

        //     // console.log( 'spell name', shadow.querySelector( 'meta[property="og:title"]' ).getAttribute( 'content' ) );
        //     // console.log( 'spell duration', shadow.ownerDocument.evaluate( "//strong[contains(., 'Duration:')]", document, null, XPathResult.ANY_TYPE, null ).iterateNext().nextSibling.nextSibling );
            
        //     // console.log( this.responseText );
        // }
          
        // var oReq = new XMLHttpRequest();
        // oReq.addEventListener( "load", reqListener );
        // oReq.open( "GET", url );
        // oReq.send();
        // this.httpClient.get( url ).subscribe( f => { 
        //     console.log( 'testingasdf' );
        //  } );
        // // this.ipcService.sendTestModel( `Target Name --== Dot Name ==--` );
        // this.ipcService.sendTestFn( '[Fri Oct 02 09:34:19 2020] You begin casting Funeral Pyre of Kelador.' );
        // window.setTimeout( () => { this.ipcService.sendTestFn( '[Fri Oct 02 09:34:25 2020] A carrion beetle hatchling has taken 350 damage from your Funeral Pyre of Kelador.' ); }, 1000 );
        // // A carrion beetle hatchling has taken 350 damage from your Funeral Pyre of Kelador.
        // window.setTimeout( () => { this.ipcService.sendTestFn( '[Fri Oct 02 09:34:21 2020] a carrion beetle hatchling is enveloped in a funeral pyre.' ); }, 2000 );
        // window.setTimeout( () => { this.ipcService.sendTestFn( '[Fri Oct 02 09:34:25 2020] A carrion beetle hatchling has taken 350 damage from your Funeral Pyre of Kelador.' ); }, 6000 );
        // window.setTimeout( () => { this.ipcService.sendTestFn( '[Fri Oct 02 09:34:25 2020] You have slain a carrion beetle hatchling!' ); }, 6000 );

        // if ( this._testId > 0 ) {
        //     window.clearInterval( this._testId );
        //     this._testId = null;
        //     this._testIndex = 0;
        // } else {
        //     for ( var i = 0; i < this._testdata.length; i++ ){
        //         let _i = i;
        //         window.setTimeout( () => {
        //             console.log( 'sending', _i, this._testdata[ _i ] );
        //             this.ipcService.sendTestFn( this._testdata[ _i ] )
        //         }, i * 1000 );
        //     }
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1) } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1) } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1), critical: true } );
        //     // this._testId = window.setInterval( () => {
        //     //     // this.ipcService.sendTestFn( { overlayId: this._testDealtOverlayId, dealt: true, text: '' + Math.floor(Math.random() * 999 + 1) } );
        //     // }, 1000 );
        // }
        
    }

}
