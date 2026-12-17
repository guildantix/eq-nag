/**
 * The report of what an install of a share or package skipped or changed: how the lines of the
 * report read, in the app log, in the Nag console and in the text the user can copy. The cleaning
 * code, the main process and the app window all read this one file, so the three places always say
 * the same thing. It has no dependencies, so the app bundle can import it.
 *
 * A report is a plain object:
 * { shareName, receivedCount, installedCount, skippedCount, correctedCount, soundSkippedCount,
 * items, omittedItemCount }. Each item is { kind, triggerName, folderPath, field, reason, usedBy,
 * soundFileName } where kind is 'skipped', 'corrected' or 'soundSkipped'.
 */

/**
 * The most items a report keeps. A share holds at most 10,000 triggers, and a report that long
 * would only slow the install down and fill the log, so the counts stay exact but the list stops.
 */
const maxReportItems = 3000;
/** The longest name, folder path or reason that a report item keeps. */
const maxReportTextLength = 300;
/** The most trigger names listed behind one skipped sound. */
const maxSoundUsers = 50;










/**
 * The characters that are never kept in a report text: control characters, which could start a
 * forged line in the app log, and the characters that switch the writing direction, which could
 * make a name read as another name.
 */
const unsafeReportCharacters = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;










/**
 * Cuts a text to the length a report keeps, replaces its control and direction characters with a
 * space, and turns anything that is not text into an empty text.
 *
 * @returns {string} The safe text, cut when it was too long.
 *
 * @param {any} value The value to read.
 * @param {number} [maximumLength] The most characters to keep.
 */
function limitReportText( value, maximumLength = maxReportTextLength ) {
    if ( typeof value !== 'string' ) {
        return '';
    }

    const safeValue = value.replace( unsafeReportCharacters, ' ' );

    return safeValue.length > maximumLength ? safeValue.slice( 0, maximumLength ) + '...' : safeValue;
}










/**
 * Returns the count with its noun, such as '1 trigger' or '2 triggers'.
 *
 * @returns {string} The count and the noun in the right form.
 *
 * @param {number} count The number of things.
 * @param {string} singularNoun The noun for exactly one thing.
 */
function describeCount( count, singularNoun ) {
    return `${count} ${singularNoun}${count === 1 ? '' : 's'}`;
}










/**
 * Returns the counts of what was skipped or corrected as one phrase, such as
 * '2 triggers skipped, 3 corrected, 2 sounds skipped', or an empty text when nothing was.
 *
 * @returns {string} The phrase, without a closing full stop.
 *
 * @param {{ skippedCount: number, correctedCount: number, soundSkippedCount: number }} report The
 * report, or any object with the three counts.
 */
function describeReportCounts( report ) {
    const parts = [];

    if ( report.skippedCount > 0 ) {
        parts.push( `${describeCount( report.skippedCount, 'trigger' )} skipped` );
    }

    if ( report.correctedCount > 0 ) {
        parts.push( `${report.correctedCount} corrected` );
    }

    if ( report.soundSkippedCount > 0 ) {
        parts.push( `${describeCount( report.soundSkippedCount, 'sound' )} skipped` );
    }

    return parts.join( ', ' );
}










/**
 * Returns the name of a trigger with its folders in front, such as 'Raid / Stage 2 / Soandso'.
 *
 * @returns {string} The name with its folder path.
 *
 * @param {{ triggerName: string, folderPath: string }} item The report item.
 */
function describeTriggerPath( item ) {
    return item.folderPath ? `${item.folderPath} / ${item.triggerName}` : item.triggerName;
}










/**
 * Returns what happened to one item, such as 'skipped trigger "Raid / Soandso": It has no name.',
 * starting with a small letter so the line can follow a prefix. The reason never ends with a full
 * stop of its own, so the line always ends with exactly one.
 *
 * @returns {string} The sentence for the item.
 *
 * @param {object} item The report item.
 * @param {string} item.kind 'skipped', 'corrected' or 'soundSkipped'.
 * @param {string} item.triggerName The name of the trigger.
 * @param {string} item.folderPath The folders the trigger is in.
 * @param {string} [item.field] The field that was corrected.
 * @param {string} item.reason Why the item was skipped or corrected.
 * @param {string[]} [item.usedBy] The triggers that use a skipped sound.
 * @param {string} [item.soundFileName] The file name of a skipped sound.
 */
function describeReportItem( item ) {
    const reason = limitReportText( item.reason ).replace( /\.+$/, '' );

    if ( item.kind === 'soundSkipped' ) {
        const users = ( item.usedBy ?? [] ).map( userName => `"${userName}"` ).join( ', ' );

        return `skipped sound "${item.soundFileName}": ${reason}.${users === '' ? '' : ` Used by: ${users}.`}`;
    }

    if ( item.kind === 'corrected' ) {
        return `corrected trigger "${describeTriggerPath( item )}": field "${item.field}": ${reason}.`;
    }

    return `skipped trigger "${describeTriggerPath( item )}": ${reason}.`;
}










/**
 * Returns the sentence that says how many triggers were installed, such as
 * 'installed 268 of 270 triggers'.
 *
 * @returns {string} The sentence, without a closing full stop.
 *
 * @param {{ installedCount: number, receivedCount: number }} report The report.
 */
function describeInstalledCount( report ) {
    return `installed ${report.installedCount} of ${describeCount( report.receivedCount, 'trigger' )}`;
}










/**
 * Returns the lines of the app log for a report. The first line is an info line that says what was
 * installed, and every skipped or corrected item gets a warning line of its own.
 *
 * @returns {{ level: string, text: string }[]} The lines, with the level 'info' or 'warn'.
 *
 * @param {object} report The report.
 */
function buildReportLogLines( report ) {
    const prefix = `Share install "${report.shareName}": `;
    const counts = describeReportCounts( report );
    const lines = [ { level: 'info', text: `${prefix}${describeInstalledCount( report )}${counts === '' ? '' : `; ${counts}`}.` } ];

    report.items.forEach( item => lines.push( { level: 'warn', text: `${prefix}${describeReportItem( item )}` } ) );

    if ( report.omittedItemCount > 0 ) {
        lines.push( { level: 'warn', text: `${prefix}${describeCount( report.omittedItemCount, 'more item' )} are not listed.` } );
    }

    return lines;
}










/**
 * Returns the text the user can copy from the report window: the same lines the app log gets.
 *
 * @returns {string} The lines, one per row.
 *
 * @param {object} report The report.
 */
function buildReportText( report ) {
    return buildReportLogLines( report ).map( line => line.text ).join( '\n' );
}










/**
 * Returns the lines for the Nag console: a success line that says what was installed and, when
 * something was skipped or corrected, a problem line whose details list every item.
 *
 * @returns {{ success: { label: string, message: string },
 * problem: { label: string, message: string, payload: { reportLines: string[] } } | null }} The
 * two lines.
 *
 * @param {object} report The report.
 */
function buildReportConsoleLines( report ) {
    const counts = describeReportCounts( report );
    const success = {
        label: 'Share install:',
        message: `Installed "${report.shareName}": ${report.installedCount} of ${describeCount( report.receivedCount, 'trigger' )}.`,
    };

    if ( counts === '' ) {
        return { success: success, problem: null };
    }

    const reportLines = report.items.map( item => {
        const text = describeReportItem( item );

        return text.charAt( 0 ).toUpperCase() + text.slice( 1 );
    } );

    if ( report.omittedItemCount > 0 ) {
        reportLines.push( `${describeCount( report.omittedItemCount, 'more item' )} are not listed.` );
    }

    // The console shows a payload of this shape as a plain list of lines.
    return { success: success, problem: { label: 'Share install:', message: `"${report.shareName}": ${counts}.`, payload: { reportLines: reportLines } } };
}










/**
 * Reads a count that came from another process: a whole number that is not negative, or 0.
 *
 * @returns {number} The count.
 *
 * @param {any} value The value to read.
 */
function readCount( value ) {
    return Number.isSafeInteger( value ) && value > 0 ? value : 0;
}










/**
 * Reads one item of a report that came from another process, keeping only known fields of the
 * right type and cutting long texts.
 *
 * @returns {object | null} The safe item, or null when it is not an item.
 *
 * @param {any} source The item to read.
 */
function readReportItem( source ) {
    if ( typeof source !== 'object' || source === null ) {
        return null;
    }

    const kind = source.kind === 'corrected' || source.kind === 'soundSkipped' ? source.kind : 'skipped';
    const usedBy = Array.isArray( source.usedBy )
        ? source.usedBy.slice( 0, maxSoundUsers ).map( userName => limitReportText( userName ) )
        : [];

    return {
        kind: kind,
        triggerName: limitReportText( source.triggerName ),
        folderPath: limitReportText( source.folderPath ),
        field: limitReportText( source.field ),
        reason: limitReportText( source.reason ),
        usedBy: usedBy,
        soundFileName: limitReportText( source.soundFileName ),
    };
}










/**
 * Reads a report that came from another process (the app window sends it to the main process to be
 * logged), so a damaged one can never make the logging fail.
 *
 * @returns {object | null} The safe report, or null when it is not a report.
 *
 * @param {any} source The report to read.
 */
function readReport( source ) {
    if ( typeof source !== 'object' || source === null ) {
        return null;
    }

    const sourceItems = Array.isArray( source.items ) ? source.items : [];
    const items = sourceItems.slice( 0, maxReportItems ).map( readReportItem ).filter( item => item !== null );

    // Items that did not fit, or could not be read, are still counted as left out.
    const leftOutCount = readCount( source.omittedItemCount ) + sourceItems.length - items.length;

    return {
        shareName: limitReportText( source.shareName, 100 ),
        receivedCount: readCount( source.receivedCount ),
        installedCount: readCount( source.installedCount ),
        skippedCount: readCount( source.skippedCount ),
        correctedCount: readCount( source.correctedCount ),
        soundSkippedCount: readCount( source.soundSkippedCount ),
        items: items,
        omittedItemCount: leftOutCount,
    };
}










module.exports = {
    maxReportItems,
    maxReportTextLength,
    maxSoundUsers,
    limitReportText,
    describeCount,
    describeReportCounts,
    describeReportItem,
    buildReportLogLines,
    buildReportText,
    buildReportConsoleLines,
    readReport,
};
