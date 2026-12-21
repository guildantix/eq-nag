/**
 * Writes a synthetic .nag file with the app's own writer and reads it back, then feeds the reader
 * a zip bomb, a zip with too many entries and corrupt zips. The reader has to return the triggers
 * intact for the good file and the right error code for every bad one, without inflating more
 * than its limits. Runs without Electron.
 *
 * Run from the repository root: node tools/share-file-check.mjs
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const AdmZip = require( 'adm-zip' );
const shareFile = require( path.join( repositoryRoot, 'src/electron/utilities/share-file.js' ) );
const shareFields = require( path.join( repositoryRoot, 'src/electron/utilities/share-trigger-fields.js' ) );

const appVersion = '0.2.31';
const workFolder = fs.mkdtempSync( path.join( os.tmpdir(), 'share-file-check-' ) );
const problems = [];
let checkCount = 0;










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
 * Writes a buffer to the work folder and reads it back with the app's reader.
 *
 * @returns {any} Returns the reader's result.
 *
 * @param {Buffer} contents The file contents.
 * @param {string} fileName The file name, with its extension.
 */
function readBuffer( contents, fileName ) {

    const filePath = path.join( workFolder, fileName );
    fs.writeFileSync( filePath, contents );

    return shareFile.readShareFile( filePath, appVersion );

}










/**
 * Returns a zip with a valid manifest and the given share.json contents.
 *
 * @returns {AdmZip} Returns the zip.
 *
 * @param {Buffer} shareContents The share.json contents.
 */
function buildZip( shareContents ) {

    const zip = new AdmZip();
    zip.addFile( 'manifest.json', Buffer.from( JSON.stringify( { app: 'EQNAG', version: appVersion, type: 'triggers' } ) ) );
    zip.addFile( 'share.json', shareContents );

    return zip;

}










/**
 * Overwrites the declared uncompressed size of the named entry in both its local and central
 * headers, which is how a zip bomb hides its real size.
 *
 * @returns {Buffer} Returns the zip contents with the changed size.
 *
 * @param {Buffer} zipContents The zip contents. It is changed in place.
 * @param {string} entryName The entry name.
 * @param {number} declaredSize The size to declare.
 */
function declareSize( zipContents, entryName, declaredSize ) {

    const nameBytes = Buffer.from( entryName );
    let offset = zipContents.indexOf( nameBytes, 0 );

    while ( offset !== -1 ) {

        // A central header has its name 46 bytes in, a local header 30 bytes in.
        if ( offset >= 46 && zipContents.readUInt32LE( offset - 46 ) === 0x02014b50 ) {
            zipContents.writeUInt32LE( declaredSize, offset - 46 + 24 );
        } else if ( offset >= 30 && zipContents.readUInt32LE( offset - 30 ) === 0x04034b50 ) {
            zipContents.writeUInt32LE( declaredSize, offset - 30 + 22 );
        }

        offset = zipContents.indexOf( nameBytes, offset + nameBytes.length );

    }

    return zipContents;

}










const payload = {
    quickShares: [ {
        model: {
            triggers: [
                { triggerId: 'trig-aaa', name: 'Soandso tell alert', folderId: 'fold-1', actions: [], capturePhrases: [] },
                { triggerId: 'trig-bbb', name: 'Soandso slain alert', folderId: 'fold-1', actions: [], capturePhrases: [] },
            ],
            folders: [ { folderId: 'fold-1', name: 'Soandso folder', children: [] } ],
        },
    } ],
    files: [],
};

try {

    // The reader relies on this adm-zip version to cap inflation; without it nothing below counts.
    expectThat( shareFile.isVersionAtLeast( shareFile.installedZipLibraryVersion, shareFile.minimumZipLibraryVersion ), `adm-zip ${shareFile.installedZipLibraryVersion} is at least ${shareFile.minimumZipLibraryVersion}` );
    expectThat( shareFile.isVersionAtLeast( '0.6.10', '0.6.1' ) && !shareFile.isVersionAtLeast( '0.5.18', '0.6.1' ) && shareFile.isVersionAtLeast( '1.0.0', '0.6.1' ), 'the version comparison orders versions numerically' );

    // The good file: the app's writer, then the app's reader.
    const goodPath = path.join( workFolder, 'good.nag' );
    const writeResult = shareFile.writeShareFile( goodPath, payload, appVersion );
    expectThat( writeResult.ok === true, 'writeShareFile accepts a valid payload' );

    const goodResult = shareFile.readShareFile( goodPath, appVersion );
    const readTriggers = goodResult.ok ? goodResult.payload.quickShares[ 0 ].model.triggers : [];
    expectThat( goodResult.ok === true, `the written file reads back (${goodResult.code ?? 'ok'})` );
    expectThat( readTriggers.length === 2, 'both triggers come back' );
    expectThat( readTriggers[ 0 ]?.triggerId === 'trig-aaa' && readTriggers[ 0 ]?.name === 'Soandso tell alert', 'the first trigger is intact' );
    expectThat( readTriggers[ 1 ]?.triggerId === 'trig-bbb' && readTriggers[ 1 ]?.name === 'Soandso slain alert', 'the second trigger is intact' );
    expectThat( goodResult.ok && goodResult.manifest.app === 'EQNAG', 'the manifest comes back' );

    // Action types, as the installer cleans them. The pre-release Push Recap type becomes the
    // Features action. A damaged feature key can never fall back to Death Recap. A key on any
    // other action type is removed.
    const sharedActions = [
        { actionId: 'act-legacy', actionType: 16 },
        { actionId: 'act-bad-text', actionType: 11, featureKey: 'Bad Key!' },
        { actionId: 'act-object', actionType: 11, featureKey: { a: 1 } },
        { actionId: 'act-null', actionType: 11, featureKey: null },
        { actionId: 'act-number', actionType: 11, featureKey: 5 },
        { actionId: 'act-future', actionType: 11, featureKey: 'future-thing' },
        { actionId: 'act-death', actionType: 11 },
        { actionId: 'act-new-type', actionType: 17 },
        { actionId: 'act-text', actionType: 0, featureKey: 'push-recap' },
    ];
    const actionResult = shareFields.normalizeSharedTriggers( [ { triggerId: 'trig-act', name: 'Soandso action check', capturePhrases: [ { phraseId: 'phrase-1', phrase: 'Soandso tells you' } ], actions: sharedActions } ] );
    const readActions = actionResult.triggers[ 0 ]?.actions ?? [];
    const findAction = actionId => readActions.find( action => action.actionId === actionId );
    expectThat( actionResult.triggers.length === 1, 'the trigger with the action cases is kept' );
    expectThat( findAction( 'act-legacy' )?.actionType === 11 && findAction( 'act-legacy' )?.featureKey === 'push-recap', 'action type 16 becomes Features with the push-recap key' );
    expectThat( findAction( 'act-bad-text' )?.featureKey === 'unknown', 'a badly formed feature key becomes unknown' );
    expectThat( findAction( 'act-object' )?.featureKey === 'unknown', 'a feature key that is an object becomes unknown' );
    expectThat( findAction( 'act-null' )?.featureKey === 'unknown', 'a feature key that is null becomes unknown' );
    expectThat( findAction( 'act-number' )?.featureKey === 'unknown', 'a feature key that is a number becomes unknown' );
    expectThat( findAction( 'act-future' )?.featureKey === 'future-thing', 'a well-formed key this version does not know is kept' );
    expectThat( findAction( 'act-death' )?.actionType === 11 && findAction( 'act-death' )?.featureKey === undefined, 'a Features action without a key stays Death Recap' );
    expectThat( findAction( 'act-new-type' ) === undefined, 'an action type above the highest known type is dropped' );
    expectThat( findAction( 'act-text' )?.actionType === 0 && findAction( 'act-text' )?.featureKey === undefined, 'a feature key on an action that is not Features is removed' );

    // A high ratio entry whose header tells the truth is refused from the declared size alone.
    const honestBomb = buildZip( Buffer.alloc( shareFile.maxUnpackedBytes + 1024 * 1024 ) ).toBuffer();
    expectThat( honestBomb.length < shareFile.maxFileBytes, 'the honest bomb is small enough to reach the unpack check' );
    expectThat( readBuffer( honestBomb, 'honest-bomb.nag' ).code === 'unpackTooLarge', 'an entry that declares too much is unpackTooLarge' );

    // A bomb that declares a small size: the inflate has to stop at the declared size.
    const bigShare = Buffer.alloc( 8 * 1024 * 1024, 0x20 );

    for ( const declaredSize of [ 0, 100 ] ) {
        const lyingBomb = declareSize( buildZip( bigShare ).toBuffer(), 'share.json', declaredSize );
        const lyingResult = readBuffer( lyingBomb, `lying-bomb-${declaredSize}.nag` );
        expectThat( lyingResult.ok === false && ( lyingResult.code === 'unpackTooLarge' || lyingResult.code === 'damaged' ), `an entry that declares ${declaredSize} bytes but inflates to 8 MB is refused (${lyingResult.code})` );
    }

    // Too many entries.
    const crowded = buildZip( Buffer.from( '{}' ) );

    for ( let index = 0; index <= shareFile.maxZipEntries; index++ ) {
        crowded.addFile( `extra-${index}.txt`, Buffer.from( 'x' ) );
    }

    expectThat( readBuffer( crowded.toBuffer(), 'crowded.nag' ).code === 'notNagFile', 'a zip with too many entries is notNagFile' );

    // Corrupt files.
    expectThat( readBuffer( Buffer.from( 'this is not a zip file at all' ), 'text.nag' ).code === 'damaged', 'random text with a .nag name is damaged' );

    const goodBytes = fs.readFileSync( goodPath );
    expectThat( readBuffer( goodBytes.subarray( 0, Math.floor( goodBytes.length / 2 ) ), 'truncated.nag' ).code === 'damaged', 'a truncated zip is damaged' );

    const flippedBytes = Buffer.from( goodBytes );
    const shareNameOffset = flippedBytes.indexOf( Buffer.from( 'share.json' ) );
    flippedBytes[ shareNameOffset + 'share.json'.length + 5 ] ^= 0xff;
    const flippedResult = readBuffer( flippedBytes, 'flipped.nag' );
    expectThat( flippedResult.ok === false, `a zip with damaged entry data is refused (${flippedResult.code})` );

    expectThat( readBuffer( Buffer.alloc( 0 ), 'empty.nag' ).code === 'damaged', 'an empty file is damaged' );

    // A file from a newer version warns only about keys and action types this version lacks. Keys
    // that the import allowlist keeps must not be listed, because they work.
    const buildNewerPayload = actions => ( {
        quickShares: [ {
            model: {
                triggers: [ { triggerId: 'trig-new', name: 'Soandso newer check', folderId: 'fold-1', actions: actions, capturePhrases: [] } ],
                folders: [ { folderId: 'fold-1', name: 'Soandso folder', children: [] } ],
            },
        } ],
        files: [],
    } );
    const knownNewerResult = readBuffer(
        shareFile.buildShareBuffer( buildNewerPayload( [ { actionId: 'act-known', actionType: 0, useCustomColor: true, restartOnDuplicate: true, phraseId: 'phrase-1' } ] ), '9.0.0' ),
        'newer-known.nag'
    );
    const knownNewerWarning = knownNewerResult.ok ? knownNewerResult.warnings.find( warning => warning.code === 'newerVersion' ) : undefined;
    expectThat( knownNewerResult.ok === true && knownNewerWarning !== undefined, 'a newer file still gives the newer version warning' );
    expectThat( knownNewerWarning?.unknownCount === 0 && knownNewerWarning?.unknownKeys?.length === 0, `useCustomColor, restartOnDuplicate and phraseId are not unknown (${knownNewerWarning?.unknownKeys})` );

    const unknownNewerResult = readBuffer(
        shareFile.buildShareBuffer( buildNewerPayload( [ { actionId: 'act-future', actionType: 0, useCustomColor: true, futureSetting: 1 }, { actionId: 'act-future-type', actionType: 99 } ] ), '9.0.0' ),
        'newer-unknown.nag'
    );
    const unknownNewerWarning = unknownNewerResult.ok ? unknownNewerResult.warnings.find( warning => warning.code === 'newerVersion' ) : undefined;
    expectThat( unknownNewerWarning?.unknownKeys?.includes( 'futureSetting' ) === true, 'a made-up action key is still reported' );
    expectThat( unknownNewerWarning?.unknownKeys?.includes( 'actionType 99' ) === true, 'an unknown action type is still reported' );
    expectThat( unknownNewerWarning?.unknownCount === 2, `only the two unknown entries are counted (${unknownNewerWarning?.unknownCount})` );

    // An old zip library: load a second copy of the reader with a stubbed adm-zip version.
    const zipLibraryPackagePath = require.resolve( 'adm-zip/package.json' );
    const shareFilePath = require.resolve( path.join( repositoryRoot, 'src/electron/utilities/share-file.js' ) );
    const realZipLibraryPackage = require.cache[ zipLibraryPackagePath ];

    try {
        require.cache[ zipLibraryPackagePath ] = { id: zipLibraryPackagePath, filename: zipLibraryPackagePath, loaded: true, exports: { version: '0.5.10' } };
        delete require.cache[ shareFilePath ];

        const oldLibraryShareFile = require( shareFilePath );
        const refused = oldLibraryShareFile.readShareFile( goodPath, appVersion );
        expectThat( refused.ok === false && refused.code === 'zipUnavailable', `a zip is refused as zipUnavailable with an old zip library (${refused.code})` );
    } finally {
        require.cache[ zipLibraryPackagePath ] = realZipLibraryPackage;
        delete require.cache[ shareFilePath ];
    }

} finally {
    fs.rmSync( workFolder, { recursive: true, force: true } );
}

if ( problems.length > 0 ) {
    problems.forEach( problem => console.error( `FAIL: ${problem}` ) );
    console.error( `share-file-check: ${problems.length} of ${checkCount} checks failed.` );
    process.exit( 1 );
}

console.log( `share-file-check: ${checkCount} of ${checkCount} checks passed.` );
