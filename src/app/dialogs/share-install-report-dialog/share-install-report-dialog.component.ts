import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ShareInstallReport, ShareReportItem } from 'src/app/core.model';
import { IpcService } from 'src/app/ipc.service';
import { buildReportText } from '../../../electron/utilities/share-report';

/**
 * Shows what an install skipped or changed. This is the triggers that were not installed, the
 * triggers that were installed with a change, and the sounds that were not installed. The author
 * of the share wrote everything in the report, so the dialog shows it only as text, never as HTML.
 */
@Component( {
    selector: 'app-share-install-report-dialog',
    templateUrl: 'share-install-report-dialog.component.html',
    styleUrls: [ 'share-install-report-dialog.component.scss', '../dialog.styles.scss', '../../core.scss' ],
} )
export class ShareInstallReportDialogComponent {

    public skippedItems: ShareReportItem[] = [];
    public correctedItems: ShareReportItem[] = [];
    public soundItems: ShareReportItem[] = [];

    constructor(
        public dialogRef: MatDialogRef<ShareInstallReportDialogComponent>,
        @Inject( MAT_DIALOG_DATA ) public report: ShareInstallReport,
        private ipcService: IpcService,
        private snackBar: MatSnackBar,
    ) {
        this.skippedItems = report.items.filter( item => item.kind === 'skipped' );
        this.correctedItems = report.items.filter( item => item.kind === 'corrected' );
        this.soundItems = report.items.filter( item => item.kind === 'soundSkipped' );
    }










    /**
     * Copies the report to the clipboard, as the same lines the app log gets.
     */
    public copyReport(): void {
        this.ipcService.sendTextToClipboard( buildReportText( this.report ) );
        this.snackBar.open( 'Report copied to the clipboard.', 'dismiss', { duration: 2500 } );
    }










    /**
     * Closes the dialog.
     */
    public close(): void {
        this.dialogRef.close();
    }

}
