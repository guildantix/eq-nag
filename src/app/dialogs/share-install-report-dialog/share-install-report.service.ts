import { Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ShareInstallReport, ShareInstallResult } from 'src/app/core.model';
import { IpcService } from 'src/app/ipc.service';
import { limitReportText, readReport } from '../../../electron/utilities/share-report';
import { ShareInstallReportDialogComponent } from './share-install-report-dialog.component';
import { ShareInstallSnackBarComponent } from './share-install-snack-bar.component';

/**
 * Tells the user how an install of a package or share went. It does this for every kind of install
 * (a package install or update, a quick share or a .nag file). When something was skipped or
 * changed, the message has a Details button that opens the report. The report is also written to
 * the app log and the Nag console.
 */
@Injectable( { providedIn: 'root' } )
export class ShareInstallReportService {

    constructor(
        private snackBar: MatSnackBar,
        private dialog: MatDialog,
        private ipcService: IpcService,
    ) { }










    /**
     * Shows the message after an install, and records the report of the install.
     *
     * @param shareName The name of what was installed, such as a package name.
     * @param installResult The result of the install, with the sounds that were skipped added.
     * @param successMessage The message to show when the install worked and nothing was left out.
     * @param successDuration How long that message stays, in milliseconds.
     */
    public showOutcome(
        shareName: string, installResult: ShareInstallResult, successMessage: string, successDuration: number = 2500
    ): void {

        // The name and the items come from a shared file, so control and direction characters are
        // replaced before anything is shown, copied or logged.
        const safeShareName = limitReportText( shareName, 100 );
        const message = ShareInstallResult.describeOutcome( installResult, successMessage, safeShareName );

        const report = Object.assign(
            new ShareInstallReport(), readReport( ShareInstallReport.fromResult( safeShareName, installResult ) )
        );

        this.ipcService.logShareInstallReport( report );

        // A failed install still has the reason each trigger was left out. The user needs these
        // reasons to fix the share, so they are logged and can be opened like any other report.
        if ( !installResult.installComplete ) {
            if ( report.items.length === 0 ) {
                this.snackBar.open( message, 'dismiss', { duration: 8000 } );
                return;
            }

            this.snackBar.openFromComponent( ShareInstallSnackBarComponent, {
                data: { message: message },
                duration: 20000,
            } ).onAction().subscribe( () => this.showReport( report ) );
            return;
        }

        if ( !ShareInstallResult.hasFindings( installResult ) ) {
            this.snackBar.open( message, 'dismiss', { duration: successDuration } );
            return;
        }

        // The message stays long enough to read, and the report can be opened from it.
        const snackBarRef = this.snackBar.openFromComponent( ShareInstallSnackBarComponent, {
            data: { message: message },
            duration: 20000,
        } );

        snackBarRef.onAction().subscribe( () => this.showReport( report ) );

    }










    /**
     * Opens the report window for the given report.
     *
     * @param report The report to show.
     */
    public showReport( report: ShareInstallReport ): void {
        this.dialog.open( ShareInstallReportDialogComponent, {
            width: '750px',
            maxHeight: '80vh',
            height: 'auto',
            data: report,
            panelClass: 'app-dialog',
            autoFocus: false,
        } );
    }

}
