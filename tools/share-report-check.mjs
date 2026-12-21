/**
 * Checks the install report of a share or package. A trigger without a capture phrase is
 * installed. An empty phrase is removed and reported. Data the app writes itself produces no
 * report, and neither does the harmless tidying of older data. A real change names its field and
 * its reason. A skipped sound lists the triggers that use it. The lines of the report read the
 * same everywhere.
 *
 * The model classes of the app build the synthetic triggers. The TypeScript of the app is bundled
 * with esbuild, so the real exporter and the real message code run. Runs without Electron.
 *
 * Run from the repository root: node tools/share-report-check.mjs
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const workFolder = fs.mkdtempSync( path.join( os.tmpdir(), 'share-report-check-' ) );
const problems = [];
let checkCount = 0;

const triggerModels = require( path.join( repositoryRoot, 'src/electron/data/models/trigger.js' ) );
const shareFields = require( path.join( repositoryRoot, 'src/electron/utilities/share-trigger-fields.js' ) );
const shareReport = require( path.join( repositoryRoot, 'src/electron/utilities/share-report.js' ) );










/**
 * Records a problem when the condition is false.
 *
 * @param {boolean} condition Whether the check passed.
 * @param {string} description What was checked.
 */
function expectThat( condition, description ) {

    checkCount++;

    if ( !condition ) {
        problems.push( description );
    }

}










/**
 * Bundles a TypeScript file of the app into one CommonJS file in the work folder and loads it.
 * This way the check runs the app's own code.
 *
 * @returns {any} The exports of the bundled file.
 *
 * @param {string} relativePath The path of the file from the repository root.
 * @param {string} outputName The name of the bundle in the work folder.
 */
function loadAppFile( relativePath, outputName ) {

    const esbuild = require( 'esbuild' );
    const outputPath = path.join( workFolder, outputName );

    esbuild.buildSync( {
        entryPoints: [ path.join( repositoryRoot, relativePath ) ],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        outfile: outputPath,
        tsconfig: path.join( repositoryRoot, 'tsconfig.json' ),
        logLevel: 'error',
        external: [ 'electron' ],
    } );

    return require( outputPath );

}










/**
 * Cleans one share the way an install does, with a folder tree that has a nested folder.
 *
 * @returns {any} The result of cleaning the share, and the cleaned model under model.
 *
 * @param {object[]} triggers The shared triggers.
 */
function cleanShare( triggers ) {

    const model = {
        folders: [ { folderId: 'folder-raid', name: 'Raid', children: [ { folderId: 'folder-stage', name: 'Stage 2', children: [] } ] } ],
        triggers: triggers,
    };
    const result = shareFields.normalizeSharedModel( model );

    return Object.assign( result, { model: model } );

}










/**
 * Returns a plain trigger with one capture phrase, as a share carries it.
 *
 * @returns {any} The trigger.
 *
 * @param {string} triggerId The id of the trigger.
 * @param {string} name The name of the trigger.
 * @param {object[]} capturePhrases The capture phrases of the trigger.
 */
function buildTrigger( triggerId, name, capturePhrases ) {
    return { triggerId: triggerId, folderId: 'folder-stage', name: name, capturePhrases: capturePhrases, actions: [] };
}










// 1. A trigger with no capture phrase is a divider, and it installs as it is.
{
    const result = cleanShare( [
        buildTrigger( 'divider-empty-list', '2.00 ----STAGE 2----', [] ),
        buildTrigger( 'divider-blank-phrase', '3.00 ----STAGE 3----', [ { phraseId: 'blank', phrase: '   ' } ] ),
        buildTrigger( 'real', 'Soandso casts a spell', [ { phraseId: 'real-phrase', phrase: 'Soandso begins to cast' } ] ),
    ] );

    expectThat( result.isUsable, 'a share of dividers and one real trigger is usable' );
    expectThat( result.installedCount === 3 && result.receivedCount === 3, 'all three triggers are installed' );
    expectThat( result.skippedCount === 0, 'a trigger with no capture phrase is not skipped' );
    expectThat( result.model.triggers[ 0 ].capturePhrases.length === 0, 'the divider keeps its empty phrase list' );
    expectThat( result.model.triggers[ 1 ].capturePhrases.length === 0, 'a blank phrase is removed, so the divider has none' );
    expectThat( result.correctedCount === 0 && result.items.length === 0, 'a divider with only blank phrases is not reported' );
}

// 2. An empty phrase next to a real one is removed, and that is reported.
{
    const result = cleanShare( [
        buildTrigger( 'mixed', 'Soandso casts a spell', [
            { phraseId: 'p1', phrase: 'Soandso begins to cast' },
            { phraseId: 'p2', phrase: '' },
        ] ),
    ] );
    const item = result.items[ 0 ];

    expectThat( result.model.triggers[ 0 ].capturePhrases.length === 1, 'the empty phrase is removed' );
    expectThat( result.correctedCount === 1 && result.items.length === 1, 'the removal is reported once' );
    expectThat( item?.kind === 'corrected' && item.field === 'capturePhrases[1]', 'the report names the path of the removed phrase' );
    expectThat( /no text/.test( item?.reason ?? '' ), 'the report says why the phrase was removed' );
    expectThat( item?.triggerName === 'Soandso casts a spell' && item.folderPath === 'Raid / Stage 2', 'the report gives the name and the folder path' );
}

// 3. A real over-length name is reported with the field and the reason.
{
    const limits = shareFields.serverShareLimits;
    const longName = 'N'.repeat( limits.maxTextLength + 5 );
    const result = cleanShare( [ Object.assign( buildTrigger( 'long', 'Short', [ { phraseId: 'p', phrase: 'hello' } ] ), { comments: longName } ) ] );
    const item = result.items[ 0 ];

    expectThat( result.model.triggers[ 0 ].comments.length === limits.maxTextLength, 'long text is cut to the limit' );
    expectThat( item?.field === 'comments', 'the report names the field that was cut' );
    expectThat( /longer than 100,000 characters\. Nag cut it\./.test( item?.reason ?? '' ), 'the report says why the text was cut' );

    const nameResult = cleanShare( [ Object.assign( buildTrigger( 'long-name', 'x', [ { phraseId: 'p', phrase: 'hello' } ] ), { name: longName } ) ] );
    const nameItem = nameResult.items[ 0 ];

    expectThat( nameItem?.field === 'name' && nameItem.triggerName.length <= 123, 'a cut name is reported as name, with a short name in the list' );
}

// 4. A skipped trigger has a reason, and a deeper field names its place.
{
    const result = cleanShare( [
        buildTrigger( 'nameless', '', [ { phraseId: 'p', phrase: 'hello' } ] ),
        buildTrigger( 'icon', 'Soandso timer', [ { phraseId: 'p', phrase: 'hello' } ] ),
        { triggerId: 'bad-action', name: 'Soandso action', folderId: 'folder-raid', capturePhrases: [ { phraseId: 'p', phrase: 'hi' } ], actions: [ { actionType: 9999 } ] },
    ] );
    const skipped = result.items.find( item => item.kind === 'skipped' );
    const removedAction = result.items.find( item => item.triggerName === 'Soandso action' );

    expectThat( result.skippedCount === 1 && skipped?.reason === 'It has no name.', 'a trigger with no name is skipped with its reason' );
    expectThat( removedAction?.field === 'actions[0]' && removedAction.folderPath === 'Raid', 'an action of an unknown type is reported with the folder path of its trigger' );
}

// 5. What the app writes itself, and the tidying of older data, produce no report at all.
{
    const trigger = new triggerModels.Trigger();
    const phrase = new triggerModels.CapturePhrase();
    const actionTypes = Object.values( triggerModels.ActionTypes ).filter( value => typeof value === 'number' );

    trigger.triggerId = 'app-trigger';
    trigger.name = 'Soandso app trigger';
    trigger.folderId = 'folder-stage';
    phrase.phraseId = 'app-phrase';
    phrase.phrase = 'Soandso tells you';
    trigger.capturePhrases = [ phrase ];
    trigger.classLevels = [ new triggerModels.CharacterClassLevel() ];
    trigger.conditions = [ new triggerModels.TriggerCondition() ];

    actionTypes.forEach( actionType => {
        const action = new triggerModels.TriggerAction();

        action.actionType = actionType;
        action.actionId = `action-${actionType}`;
        trigger.actions.push( action );
    } );

    // A share travels as JSON, so undefined fields are gone and the rest is plain data.
    const exported = JSON.parse( JSON.stringify( trigger ) );
    const result = cleanShare( [ exported ] );

    expectThat( result.items.length === 0 && result.correctedCount === 0, `the app's own trigger with ${actionTypes.length} action types gives no report` );

    // Older and looser data: numbers as text, an unknown field, a missing phrase id.
    const looseTrigger = JSON.parse( JSON.stringify( exported ) );

    looseTrigger.cooldownDuration = '30';
    looseTrigger.somethingFromAnOlderVersion = { anything: true };
    looseTrigger.actions[ 0 ].duration = '12';
    looseTrigger.actions[ 0 ].displayText = 42;
    looseTrigger.actions[ 0 ].anotherOldField = 'x';
    delete looseTrigger.capturePhrases[ 0 ].phraseId;

    const looseResult = cleanShare( [ looseTrigger ] );
    const cleanedLoose = looseResult.model.triggers[ 0 ];

    expectThat( looseResult.items.length === 0 && looseResult.correctedCount === 0, 'numbers as text, unknown fields and a missing phrase id give no report' );
    expectThat( cleanedLoose.cooldownDuration === 30 && cleanedLoose.actions[ 0 ].duration === 12, 'text numbers are still converted' );
    expectThat( cleanedLoose.actions[ 0 ].displayText === '42' && cleanedLoose.somethingFromAnOlderVersion === undefined, 'a number becomes text and unknown fields are still dropped' );
    expectThat( typeof cleanedLoose.capturePhrases[ 0 ].phraseId === 'string' && cleanedLoose.capturePhrases[ 0 ].phraseId !== '', 'a missing phrase id is still filled in' );
}

// 6. The list of items has a limit, but the counts stay exact.
{
    const flawed = [];

    for ( let index = 0; index < shareReport.maxReportItems + 20; index++ ) {
        flawed.push( buildTrigger( `flawed-${index}`, `Flawed ${index}`, [ { phraseId: `p${index}`, phrase: 'hello' }, { phraseId: `q${index}`, phrase: '' } ] ) );
    }

    const result = cleanShare( flawed );

    expectThat( result.items.length === shareReport.maxReportItems, 'the report keeps at most maxReportItems items' );
    expectThat( result.omittedItemCount === 20 && result.correctedCount === flawed.length, 'the counts stay exact when the list is full' );
}

// 7. The lines of the report are the same in the log, the console and the copied text.
{
    const report = {
        shareName: 'Raid Pack',
        receivedCount: 270,
        installedCount: 268,
        skippedCount: 2,
        correctedCount: 3,
        soundSkippedCount: 1,
        items: [
            { kind: 'skipped', triggerName: 'Soandso one', folderPath: 'Raid / Stage 2', reason: 'It has no name.' },
            { kind: 'corrected', triggerName: 'Soandso two', folderPath: '', field: 'Name', reason: 'The text was cut.' },
            { kind: 'soundSkipped', triggerName: '', folderPath: '', soundFileName: 'alarm.mp3', reason: 'The file is too large', usedBy: [ 'Soandso one', 'Soandso two' ] },
        ],
        omittedItemCount: 0,
    };
    const logLines = shareReport.buildReportLogLines( report );
    const consoleLines = shareReport.buildReportConsoleLines( report );

    expectThat( logLines[ 0 ].level === 'info' && logLines[ 0 ].text === 'Share install "Raid Pack": installed 268 of 270 triggers; 2 triggers skipped, 3 corrected, 1 sound skipped.', 'the info line says what was installed' );
    expectThat( logLines[ 1 ].text === 'Share install "Raid Pack": skipped trigger "Raid / Stage 2 / Soandso one": It has no name.', 'a skipped trigger line has its path and reason' );
    expectThat( logLines[ 2 ].text === 'Share install "Raid Pack": corrected trigger "Soandso two": field "Name": The text was cut.', 'a corrected trigger line has its field and reason' );
    expectThat( logLines[ 3 ].text === 'Share install "Raid Pack": skipped sound "alarm.mp3": The file is too large. Used by: "Soandso one", "Soandso two".', 'a skipped sound line lists its users' );
    expectThat( logLines.slice( 1 ).every( line => line.level === 'warn' ), 'every item is a warning line' );
    expectThat( shareReport.buildReportText( report ) === logLines.map( line => line.text ).join( '\n' ), 'the copied text is the log lines' );
    expectThat( consoleLines.success.message === 'Installed "Raid Pack": 268 of 270 triggers.', 'the console success line says what was installed' );
    expectThat( consoleLines.problem.message === '"Raid Pack": 2 triggers skipped, 3 corrected, 1 sound skipped.', 'the console problem line has the counts' );
    expectThat( consoleLines.problem.payload.reportLines.length === 3, 'the console details list every item' );

    const cleanReport = Object.assign( {}, report, { skippedCount: 0, correctedCount: 0, soundSkippedCount: 0, items: [] } );

    expectThat( shareReport.buildReportConsoleLines( cleanReport ).problem === null, 'a clean install has no problem line' );

    const hostile = shareReport.readReport( { shareName: 5, items: [ null, 'x', { kind: 'other', reason: 'r'.repeat( 5000 ), usedBy: 'nope' } ], skippedCount: -4, installedCount: 'x' } );

    expectThat( hostile.items.length === 1 && hostile.items[ 0 ].reason.length < 400 && hostile.items[ 0 ].usedBy.length === 0, 'a report from another process is cut down to safe values' );
    expectThat( hostile.skippedCount === 0 && hostile.installedCount === 0 && hostile.shareName === '', 'counts and names of a damaged report fall back to empty values' );
    expectThat( shareReport.readReport( 'text' ) === null, 'something that is not a report is ignored' );

    // Items past the cap and items that can not be read are counted as left out.
    const bigSource = { shareName: 'Raid Pack', items: [], omittedItemCount: 5 };

    for ( let index = 0; index < shareReport.maxReportItems + 10; index++ ) {
        bigSource.items.push( { kind: 'skipped', triggerName: `T${index}`, reason: 'r' } );
    }

    bigSource.items.push( null );

    const big = shareReport.readReport( bigSource );

    expectThat( big.items.length === shareReport.maxReportItems && big.omittedItemCount === 5 + 10 + 1, 'readReport counts the items it leaves out' );
    expectThat( shareReport.buildReportLogLines( big ).pop().text.endsWith( '16 more items are not listed.' ), 'the log ends with the number of items not listed' );

    // The app log gets at most 200 item lines, so one bad package cannot push the log history out.
    const appLogLines = shareReport.buildReportLogLines( big, shareReport.maxLoggedItemLines );

    expectThat( shareReport.maxLoggedItemLines === 200, 'the app log keeps 200 item lines' );
    expectThat( appLogLines.length === 1 + 200 + 1, 'the app log has the info line, 200 item lines and one closing line' );
    expectThat( appLogLines.pop().text === `Share install "Raid Pack": ${shareReport.maxReportItems - 200 + 16} more items not logged; see the report window.`, 'the closing line counts every item not logged' );
    expectThat( shareReport.buildReportLogLines( big ).length === 1 + shareReport.maxReportItems + 1, 'the copied text keeps every item' );
    expectThat( shareReport.buildReportLogLines( report, shareReport.maxLoggedItemLines ).length === 4, 'a short report is logged in full' );

    // A failed install has no complete flag in the report, but its reasons are read and logged.
    const failed = shareReport.readReport( { shareName: 'Raid Pack', receivedCount: 1, installedCount: 0, skippedCount: 1, items: [ { kind: 'skipped', triggerName: 'Soandso one', reason: 'It is damaged.' } ] } );

    expectThat( shareReport.buildReportLogLines( failed, 200 ).length === 2 && failed.items.length === 1, 'a failed install report keeps its per-trigger reasons' );
    expectThat( failed.isInstallComplete === true && shareReport.readReport( { items: [] } ).isInstallComplete === true, 'a report without the flag reads as a finished install' );

    const failedReport = shareReport.readReport( { shareName: 'Raid Pack', isInstallComplete: false, receivedCount: 1, skippedCount: 1, items: [ { kind: 'skipped', triggerName: 'Soandso one', reason: 'It is damaged.' } ] } );
    const failedLogLines = shareReport.buildReportLogLines( failedReport );
    const failedConsoleLines = shareReport.buildReportConsoleLines( failedReport );

    expectThat( failedReport.isInstallComplete === false, 'readReport keeps the failed flag' );
    expectThat( failedLogLines[ 0 ].level === 'warn' && failedLogLines[ 0 ].text === 'Share install "Raid Pack": could not install: the shared data is damaged. 1 problem listed.', 'the log summary of a failed install says so plainly' );
    expectThat( failedLogLines.length === 2 && failedLogLines[ 1 ].text.includes( 'It is damaged' ), 'the failed install log still lists the reasons' );
    expectThat( failedConsoleLines.success === null, 'a failed install has no success line in the console' );
    expectThat( failedConsoleLines.problem.message === 'Could not install "Raid Pack": the shared data is damaged. 1 problem listed.', 'the console problem line of a failed install says so plainly' );
    const partialReport = shareReport.readReport( { shareName: 'Raid Pack', isInstallComplete: false, receivedCount: 5, installedCount: 2, skippedCount: 1, items: [ { kind: 'skipped', triggerName: 'Soandso one', reason: 'It is damaged.' } ] } );

    expectThat( shareReport.buildReportLogLines( partialReport )[ 0 ].text === 'Share install "Raid Pack": could not finish: 2 of 5 triggers installed before the error. 1 problem listed.', 'a failure after some triggers went in says how many' );
    expectThat( shareReport.buildReportConsoleLines( partialReport ).problem.message === 'Could not finish "Raid Pack": 2 of 5 triggers installed before the error. 1 problem listed.', 'the console says the same for a partial failure' );
    expectThat( shareReport.buildReportConsoleLines( shareReport.readReport( { shareName: 'Raid Pack', isInstallComplete: false } ) ).problem !== null, 'a failed install with no items still has a console line' );
}

// 7b. Control and direction characters never reach the log, the console or the copied text.
{
    const forged = 'evil\n[2026-01-01 00:00:00.000] [info]  forged line\u001b[31m \u202eeman';
    const report = shareReport.readReport( {
        shareName: forged,
        receivedCount: 1,
        installedCount: 0,
        skippedCount: 1,
        items: [ { kind: 'skipped', triggerName: forged, folderPath: forged, field: forged, reason: forged, soundFileName: forged, usedBy: [ forged ] } ],
    } );
    const unsafe = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
    const lines = shareReport.buildReportLogLines( report );
    const consoleLines = shareReport.buildReportConsoleLines( report );

    expectThat( lines.length === 2 && lines.every( line => !unsafe.test( line.text ) ), 'a forged name makes no extra log line and has no control characters' );
    expectThat( shareReport.buildReportText( report ).split( '\n' ).length === 2 && !unsafe.test( shareReport.buildReportText( report ).replace( /\n/g, '' ) ), 'the copied text has one row per line and no control or direction characters' );
    expectThat( !unsafe.test( consoleLines.success.message + consoleLines.problem.message + consoleLines.problem.payload.reportLines.join( '' ) ), 'the console lines have none either' );
    expectThat( shareReport.limitReportText( 'a\u2067b\u0085c' ) === 'a b c', 'limitReportText replaces each such character with a space' );

    const hostileShare = cleanShare( [ buildTrigger( 'forged', forged, [ { phraseId: 'p', phrase: 'hi' }, { phraseId: 'q', phrase: '' } ] ) ] );

    expectThat( !unsafe.test( hostileShare.items[ 0 ].triggerName ), 'a trigger name from a share is made safe when the report item is built' );
}

// 7c. Booleans written as words or as 1 and 0 are converted without a report. Others are reported.
{
    const trigger = buildTrigger( 'booleans', 'Soandso booleans', [ { phraseId: 'p', phrase: 'hi', ignoreCase: 'true', useRegEx: 0 } ] );

    trigger.useCooldown = '1';
    trigger.enabled = 'False';
    trigger.actions = [ { actionType: 0, flash: 'yes' } ];

    const result = cleanShare( [ trigger ] );
    const cleaned = result.model.triggers[ 0 ];

    expectThat( cleaned.useCooldown === true && cleaned.enabled === false, 'trigger booleans written as words or numbers are converted' );
    expectThat( cleaned.capturePhrases[ 0 ].ignoreCase === true && cleaned.capturePhrases[ 0 ].useRegEx === false, 'phrase booleans are converted too' );
    expectThat( result.items.length === 1 && result.items[ 0 ].field === 'actions[0].flash', 'only the value that is not a boolean is reported' );
}

// 7d. Fields are named by their JSON path.
{
    const result = cleanShare( [ Object.assign( buildTrigger( 'label', 'Soandso label', [ { phraseId: 'p', phrase: 'hi' }, { phraseId: 'q', phrase: 'ho', useRegEx: {} } ] ), { allakhazamUrl: [] } ) ] );
    const fields = result.items.map( item => item.field );

    expectThat( fields.includes( 'capturePhrases[1].useRegEx' ), 'a field of a capture phrase is named by its path' );
    expectThat( fields.includes( 'allakhazamUrl' ), 'a field of the trigger is named by its key' );
}

// 7e. A null phrase id in an action is reported at its path, with what the value was.
{
    const trigger = buildTrigger( 'null-phrase', 'Soandso null phrase', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = [ { actionType: 0, phrases: [ 'p', null ] } ];

    const result = cleanShare( [ trigger ] );
    const item = result.items[ 0 ];

    expectThat( result.items.length === 1 && item.field === 'actions[0].phrases[1]', 'a null phrase link is reported at actions[0].phrases[1]' );
    expectThat( item?.reason === 'The value was null, not text. Nag removed it.', 'the reason says the value was null' );
    expectThat( result.model.triggers[ 0 ].actions[ 0 ].phrases.length === 1, 'the null phrase link is removed' );
    expectThat( shareReport.describeReportItem( item ) === 'corrected trigger "Raid / Stage 2 / Soandso null phrase": field "actions[0].phrases[1]": The value was null, not text. Nag removed it.', 'the console line reads well' );
}

// 7f. An action with no usable actionType is reported at its place in the list.
{
    const trigger = buildTrigger( 'empty-action', 'Soandso empty action', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = Array.from( { length: 12 }, () => ( { actionType: 0 } ) );
    trigger.actions.push( { actionType: null } );
    trigger.actions.push( { name: 'Soandso without type' } );
    trigger.actions.push( { actionType: 9999 } );
    trigger.actions.push( { actionType: null } );

    const result = cleanShare( [ trigger ] );
    const reasonByField = new Map( result.items.map( item => [ item.field, item.reason ] ) );

    expectThat( result.model.triggers[ 0 ].actions.length === 12, 'the four actions without a known type are removed' );
    expectThat( /^The action has no actionType \(it is null\)\. Nag removed it\. Also in 1 other entry\.$/.test( reasonByField.get( 'actions[12]' ) ?? '' ), 'the null actionType is reported at actions[12], with a count of the others' );
    expectThat( result.items.length === 3, 'the three flaws are three lines, because the reasons differ' );
    expectThat( reasonByField.get( 'actions[13]' ) === 'The action has no actionType (it is missing). Nag removed it.', 'a missing actionType is reported at its own path' );
    expectThat( reasonByField.get( 'actions[14]' ) === 'The actionType is not a known number. Nag removed the action.', 'an unknown actionType number is reported without the number' );
}

// 7f2. Different wrong action type numbers join into one line. A text type has one line only.
{
    const trigger = buildTrigger( 'type-numbers', 'Soandso type numbers', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = [ { actionType: 1000 }, { actionType: 2000 }, { actionType: -5 }, { actionType: 'abc' } ];

    const result = cleanShare( [ trigger ] );
    const reasonByField = new Map( result.items.map( item => [ item.field, item.reason ] ) );

    expectThat( result.items.length === 2, 'three wrong numbers and one text type are two lines' );
    expectThat( reasonByField.get( 'actions[0]' ) === 'The actionType is not a known number. Nag removed the action. Also in 2 other entries.', 'wrong numbers join into one line' );
    expectThat( reasonByField.get( 'actions[3]' ) === 'The actionType was text, not a number. Nag removed the action.', 'a text actionType is reported once, at the action' );
    expectThat( !reasonByField.has( 'actions[3].actionType' ), 'the actionType field has no line of its own' );
}

// 7f3. A removed entry is named after its list.
{
    const trigger = buildTrigger( 'entry-names', 'Soandso entry names', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.conditions = [ null ];
    trigger.classLevels = [ 5 ];
    trigger.hotkeys = [ [] ];
    trigger.actions = [ { actionType: 0, hideConditions: [ null ], endedSubActions: [ true ], excludeTargets: [ null ] } ];

    const reasonByField = new Map( cleanShare( [ trigger ] ).items.map( item => [ item.field, item.reason ] ) );

    expectThat( reasonByField.get( 'conditions[0]' ) === 'The condition was null, not an object. Nag removed it.', 'a condition is named' );
    expectThat( reasonByField.get( 'classLevels[0]' ) === 'The class level was a number, not an object. Nag removed it.', 'a class level is named' );
    expectThat( reasonByField.get( 'hotkeys[0]' ) === 'The hotkey was a list, not an object. Nag removed it.', 'a hotkey is named' );
    expectThat( reasonByField.get( 'actions[0].hideConditions[0]' ) === 'The condition was null, not an object. Nag removed it.', 'a hide condition is named' );
    expectThat( reasonByField.get( 'actions[0].endedSubActions[0]' ) === 'The sub-action was true or false, not an object. Nag removed it.', 'a sub-action is named' );
    expectThat( reasonByField.get( 'actions[0].excludeTargets[0]' ) === 'The phrase was null, not an object. Nag removed it.', 'an exclude target is named a phrase' );
}

// 7f4. Size and limit reasons read in the same form.
{
    const limits = shareFields.serverShareLimits;
    const trigger = buildTrigger( 'limits', 'Soandso limits', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = [ { actionType: 0, timerIcon: 'i'.repeat( limits.maxIconLength + 1 ), hotkeys: 1 } ];
    trigger.hotkeys = Array.from( { length: 1001 }, () => ( { hotkeyId: 'h' } ) );

    const result = cleanShare( [ trigger, Object.assign( buildTrigger( 'ids', 'Soandso ids', [ { phraseId: 'p', phrase: 'hi' } ] ), { folderId: 'constructor' } ) ] );
    const reasons = result.items.map( item => item.reason );

    expectThat( reasons.includes( 'The icon was too large to share. Nag removed it.' ), 'the icon reason reads in the new form' );
    expectThat( reasons.includes( 'The list had more than 1,000 entries. Nag removed the rest.' ), 'the list limit reason reads in the new form' );
    expectThat( reasons.includes( 'The id was not valid. Nag removed it.' ), 'the id reason reads in the new form' );
}

// 7g. The same flaw in many entries is one line with the first path and a count.
{
    const trigger = buildTrigger( 'repeat', 'Soandso repeat', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = Array.from( { length: 50 }, () => ( { actionType: 0, flash: 'yes' } ) );

    const result = cleanShare( [ trigger ] );

    expectThat( result.items.length === 1 && result.items[ 0 ].field === 'actions[0].flash', 'fifty equal flaws are one line at the first path' );
    expectThat( result.items[ 0 ].reason === 'The value was text, not true or false. Nag removed it. Also in 49 other entries.', 'the line counts the other entries' );
    expectThat( shareReport.describeReportItem( result.items[ 0 ] ).endsWith( 'Also in 49 other entries.' ), 'the console line shows the count once, with one full stop' );

    trigger.actions = [ { actionType: 0, flash: 'yes' }, { actionType: 0, flash: 'no' } ];

    const twoResult = cleanShare( [ trigger ] );

    expectThat( twoResult.items.length === 1 && twoResult.items[ 0 ].reason.endsWith( 'Also in 1 other entry.' ), 'one other entry reads in the singular' );
}

// 7h. A path uses the position the author wrote, even after earlier entries are removed.
{
    const trigger = buildTrigger( 'source-index', 'Soandso source index', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = [ { actionType: null }, { actionType: 0, flash: {} } ];

    const result = cleanShare( [ trigger ] );
    const fields = result.items.map( item => item.field );

    expectThat( result.model.triggers[ 0 ].actions.length === 1, 'the first action is removed' );
    expectThat( fields.includes( 'actions[0]' ) && fields.includes( 'actions[1].flash' ), 'the flaw of the second action still says actions[1]' );
}

// 7i. A nested sub-action has a full path, and a whole list problem is at the list path.
{
    const trigger = buildTrigger( 'nested', 'Soandso nested', [ { phraseId: 'p', phrase: 'hi' } ] );

    trigger.actions = [ { actionType: 0, endingSoonSubActions: [ { actionId: 'a1' }, { actionId: [] } ], endedSubActions: 'nope' } ];

    const result = cleanShare( [ trigger ] );
    const reasonByField = new Map( result.items.map( item => [ item.field, item.reason ] ) );

    expectThat( reasonByField.has( 'actions[0].endingSoonSubActions[1].actionId' ), 'a field of a sub-action has the full path' );
    expectThat( reasonByField.get( 'actions[0].endedSubActions' ) === 'The value was text, not a list. Nag cleared it.', 'a list that is not a list is reported at the list path' );
}

// 7j. A value inside a position, a forbidden id, and a flaw after a nested value have exact paths.
{
    const trigger = buildTrigger( 'rectangle', 'Soandso rectangle', [ { phraseId: 'p', phrase: 'hi' } ] );

    // The position comes before the id and the flash, so the field name must reset after it.
    trigger.actions = [ { actionType: 0, staticPosition: { x: 'left', y: 5 }, actionId: '__proto__', flash: 'yes' } ];

    const result = cleanShare( [ trigger ] );
    const reasonByField = new Map( result.items.map( item => [ item.field, item.reason ] ) );

    expectThat( reasonByField.has( 'actions[0].staticPosition.x' ), 'a bad value inside a position is named by the path of the value' );
    expectThat( !reasonByField.has( 'actions[0].staticPosition.y' ), 'a good value inside a position is not reported' );
    expectThat( reasonByField.get( 'actions[0].actionId' ) === 'The id was not valid. Nag removed it.', 'a forbidden id is reported at its path' );
    expectThat( reasonByField.has( 'actions[0].flash' ), 'a flaw after a nested value is named by its own key' );
    expectThat( result.items.length === 3, 'each of the three flaws is reported once' );
}

// 8. The app's own message code: the wording of the message, and the users of a skipped sound.
{
    const coreModel = loadAppFile( 'src/app/core.model.ts', 'core-model.cjs' );
    const packageFileIds = loadAppFile( 'src/app/utilities/package-file-ids.ts', 'package-file-ids.cjs' );
    const { ShareInstallResult } = coreModel;

    // The real exporter of the app window gets a trigger with default values. The trigger has
    // every action type, a hotkey, a class level and a condition. The exporter and the cleaning
    // report no change for it.
    const appTrigger = new coreModel.TriggerModel();
    const appPhrase = new coreModel.CapturePhrase();

    appTrigger.triggerId = 'angular-trigger';
    appTrigger.name = 'Soandso exported trigger';
    appPhrase.phraseId = 'angular-phrase';
    appPhrase.phrase = 'Soandso tells you';
    appTrigger.capturePhrases = [ appPhrase ];
    appTrigger.hotkeys = [ new coreModel.TriggerHotkey() ];
    appTrigger.classLevels = [ new coreModel.CharacterClassLevel() ];
    appTrigger.conditions = [ new coreModel.TriggerCondition() ];

    Object.values( coreModel.ActionTypes ).filter( value => typeof value === 'number' ).forEach( actionType => {
        const action = new coreModel.TriggerAction();

        action.actionType = actionType;
        action.actionId = `angular-action-${actionType}`;
        appTrigger.actions.push( action );
    } );

    const exportedTrigger = JSON.parse( JSON.stringify( coreModel.PackageTrigger.FromTrigger( appTrigger ) ) );
    const exportedResult = cleanShare( [ exportedTrigger ] );

    expectThat( exportedResult.items.length === 0 && exportedResult.installedCount === 1, 'a trigger from the app window exporter gives no report' );

    const result = Object.assign( new ShareInstallResult(), {
        installComplete: true,
        receivedCount: 270,
        installedCount: 268,
        skippedCount: 2,
        correctedCount: 3,
    } );
    const soundItems = packageFileIds.buildSkippedSoundItems(
        [ new packageFileIds.SkippedSound( 'sound-1', 'alarm.mp3', 'The file is too large.' ) ],
        [
            { name: 'Soandso one', actions: [ { audioFileId: 'sound-1' } ] },
            { name: 'Soandso two', actions: [ { endedPlayAudioFileId: 'sound-1' }, { endingPlayAudioFileId: 'sound-1' } ] },
            { name: 'Soandso three', actions: [ { audioFileId: 'other' } ] },
        ],
    );

    ShareInstallResult.addSoundItems( result, soundItems );

    expectThat( soundItems.length === 1 && soundItems[ 0 ].kind === 'soundSkipped', 'a skipped sound becomes one report item' );
    expectThat( JSON.stringify( soundItems[ 0 ].usedBy ) === '["Soandso one","Soandso two"]', 'the skipped sound lists each trigger that uses it once' );
    expectThat( soundItems[ 0 ].soundFileName === 'alarm.mp3' && result.soundSkippedCount === 1, 'the sound file name and the sound count are kept' );
    expectThat(
        ShareInstallResult.describeOutcome( result, 'Package install complete!', 'Raid Pack' )
            === 'Installed "Raid Pack": 268 of 270 triggers. 2 triggers skipped, 3 corrected, 1 sound skipped.',
        'the message names the share and the counts'
    );
    expectThat(
        ShareInstallResult.describeOutcome( Object.assign( new ShareInstallResult(), { installComplete: true } ), 'Package install complete!', 'Raid Pack' )
            === 'Package install complete!',
        'a clean install keeps the plain message'
    );
    expectThat( ShareInstallResult.describeOutcome( new ShareInstallResult(), 'x', 'Raid Pack' ).startsWith( 'The install failed' ), 'a failed install keeps the failure message' );

    const combined = ShareInstallResult.combine( [ result, result ] );

    const manyItems = Object.assign( new ShareInstallResult(), {
        installComplete: true,
        items: new Array( shareReport.maxReportItems ).fill( result.items[ 0 ] ),
    } );
    const capped = ShareInstallResult.combine( [ manyItems, manyItems ] );

    expectThat( capped.items.length === shareReport.maxReportItems && capped.omittedItemCount === shareReport.maxReportItems, 'combining results keeps the list at the cap and counts the rest' );
    expectThat(
        ShareInstallResult.describeOutcome( Object.assign( new ShareInstallResult(), { installComplete: true, receivedCount: 1, installedCount: 1, correctedCount: 1 } ), 'x', 'Raid Pack' )
            === 'Installed "Raid Pack": 1 of 1 trigger. 1 corrected.',
        'the message says "1 of 1 trigger"'
    );

    const longSound = packageFileIds.buildSkippedSoundItems(
        [ new packageFileIds.SkippedSound( 'sound-2', 'S'.repeat( 1000 ), 'It is bad.' ) ],
        Array.from( { length: 80 }, ( unused, index ) => ( { name: `Soandso ${index}\u202e`, actions: [ { audioFileId: 'sound-2' } ] } ) ),
    )[ 0 ];

    expectThat( longSound.soundFileName.length <= shareReport.maxReportTextLength + 3 && longSound.usedBy.length === shareReport.maxSoundUsers + 1, 'a skipped sound keeps a short name and a short list of users' );
    expectThat( !longSound.usedBy.join( '' ).includes( '\u202e' ), 'the names of the users are made safe' );

    expectThat( combined.skippedCount === 4 && combined.items.length === 2 * result.items.length, 'combining results adds the counts and the items' );
    expectThat(
        ShareInstallResult.describeOutgoingRepairs( Object.assign( new ShareInstallResult(), { skippedCount: 1, correctedCount: 2, items: [ { kind: 'skipped', triggerName: 'Soandso one' } ] } ) )
            === '1 trigger was left out because it can\'t be shared (Soandso one). 2 triggers were trimmed to fit the share limits.',
        'the wording for the sender still reads well'
    );
}

fs.rmSync( workFolder, { recursive: true, force: true } );

if ( problems.length > 0 ) {
    problems.forEach( problem => console.error( `FAILED: ${problem}` ) );
    console.error( `share-report-check: ${problems.length} of ${checkCount} checks failed.` );
    process.exit( 1 );
}

console.log( `share-report-check: all ${checkCount} checks passed.` );
