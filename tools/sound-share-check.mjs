/**
 * Checks how shared sounds are validated and stored. It builds small synthetic audio files and
 * runs them through the signature detection, the size cap, the package id resolution and the file
 * store (with Electron replaced by a stub), then confirms that package and quick share sounds are
 * limited, that sounds imported from GINA and sounds the user adds are not, and that uninstalling
 * a package only deletes the files a package import created. Runs without Electron.
 *
 * Run from the repository root: node tools/sound-share-check.mjs
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const workFolder = fs.mkdtempSync( path.join( os.tmpdir(), 'sound-share-check-' ) );
const problems = [];
let checkCount = 0;

// The file store reads its folder from Electron, so a stub points it at the work folder. The
// logger is stubbed as well, so the check never writes a log file outside that folder.
const noop = () => {};
const logPath = require.resolve( 'electron-log' );
const silentLogger = { log: noop, info: noop, warn: noop, error: noop, debug: noop };
require.cache[ logPath ] = { id: logPath, filename: logPath, loaded: true, exports: silentLogger };
const electronPath = require.resolve( 'electron' );
require.cache[ electronPath ] = {
    id: electronPath,
    filename: electronPath,
    loaded: true,
    exports: {
        app: { getPath: () => workFolder, whenReady: () => Promise.resolve() },
        ipcMain: { on() {}, handle() {} },
        BrowserWindow: class {},
    },
};

const FilesDatabaseStore = require( path.join( repositoryRoot, 'src/electron/data/files-database.js' ) );
const { hasSoundSignature, checkSoundFile } = require( path.join( repositoryRoot, 'src/electron/utilities/sound-files.js' ) );
const { resolvePackageFileId, hashFileData } = require( path.join( repositoryRoot, 'src/electron/data/package-file-ids.js' ) );
const { soundShareLimits } = require( path.join( repositoryRoot, 'src/electron/utilities/share-limits.js' ) );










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
 * Builds a buffer of MPEG 1 layer 3 frames (128 kbit/s, 44.1 kHz, 417 bytes each).
 *
 * @param {number} frameCount How many frames to write.
 * @returns {Buffer} The audio data.
 */
function buildMp3( frameCount ) {

    const frames = [];

    for ( let i = 0; i < frameCount; i++ ) {
        const frame = Buffer.alloc( 417 );
        frame[ 0 ] = 0xFF;
        frame[ 1 ] = 0xFB;
        frame[ 2 ] = 0x90;
        frame[ 3 ] = 0x00;
        frames.push( frame );
    }

    return Buffer.concat( frames );

}










/**
 * Builds a small WAV file.
 *
 * @returns {Buffer} The audio data.
 */
function buildWav() {

    const wav = Buffer.alloc( 44 );
    wav.write( 'RIFF', 0, 'latin1' );
    wav.writeUInt32LE( 36, 4 );
    wav.write( 'WAVEfmt ', 8, 'latin1' );
    return wav;

}










/**
 * Builds a buffer that starts with the given text and is padded to a size.
 *
 * @param {string} text The first bytes.
 * @param {number} size The total size in bytes.
 * @returns {Buffer} The data.
 */
function padded( text, size ) {

    const buffer = Buffer.alloc( size );
    buffer.write( text, 0, 'latin1' );
    return buffer;

}

const oggData = padded( 'OggS', 64 );
const wavData = buildWav();
const mp3Data = buildMp3( 4 );
const m4aData = Buffer.concat( [ Buffer.from( [ 0, 0, 0, 0x20 ] ), Buffer.from( 'ftypM4A ', 'latin1' ), Buffer.alloc( 32 ) ] );
const webmData = Buffer.concat( [ Buffer.from( [ 0x1A, 0x45, 0xDF, 0xA3 ] ), Buffer.alloc( 32 ) ] );
const id3Header = Buffer.from( [ 0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 20 ] );
const taggedMp3Data = Buffer.concat( [ id3Header, Buffer.alloc( 20 ), mp3Data ] );
const textData = Buffer.from( 'This is not audio, it is only a sentence of plain text.', 'latin1' );

try {

    // Signature detection, with no regard to the extension.
    expectThat( hasSoundSignature( mp3Data ), 'an MP3 is recognised' );
    expectThat( hasSoundSignature( taggedMp3Data ), 'an MP3 behind an ID3 tag is recognised' );
    expectThat( hasSoundSignature( wavData ), 'a WAV is recognised' );
    expectThat( hasSoundSignature( oggData ), 'an Ogg is recognised' );
    expectThat( hasSoundSignature( m4aData ), 'an M4A is recognised' );
    expectThat( hasSoundSignature( webmData ), 'a WebM is recognised' );
    expectThat( !hasSoundSignature( textData ), 'plain text is not recognised' );
    expectThat( !hasSoundSignature( Buffer.alloc( 5000 ) ), 'zeros are not recognised' );
    expectThat( !hasSoundSignature( Buffer.alloc( 4 ) ), 'a tiny buffer is not recognised' );
    expectThat( !hasSoundSignature( Buffer.concat( [ id3Header, Buffer.alloc( 20 ) ] ) ), 'an ID3 tag with no audio is not recognised' );

    // Size cap.
    const oversize = padded( 'OggS', soundShareLimits.maxSoundBytes + 1 );
    const atCap = padded( 'OggS', soundShareLimits.maxSoundBytes );
    expectThat( checkSoundFile( oversize )?.includes( '5 MB' ) === true, 'a sound over 5 MB is rejected with the limit named' );
    expectThat( checkSoundFile( atCap ) === null, 'a sound of exactly 5 MB is accepted' );
    expectThat( checkSoundFile( textData ) !== null, 'text is rejected by checkSoundFile' );

    // Package id resolution.
    const idCounter = { next: 0 };
    const createId = () => `new${idCounter.next++}`;
    const none = resolvePackageFileId( 'abc', 'h1', null, () => null, () => false, createId );
    expectThat( none.fileId === 'abc' && none.install === true, 'an unused id is installed under its own id' );
    const same = resolvePackageFileId( 'abc', 'h1', { status: 'ok', hash: 'h1', fileId: 'abc' }, () => null, () => false, createId );
    expectThat( same.fileId === 'abc' && same.install === false, 'identical content under the same id is reused' );
    const different = resolvePackageFileId( 'abc', 'h2', { status: 'ok', hash: 'h1', fileId: 'abc' }, () => null, () => false, createId );
    expectThat( different.fileId === 'new0' && different.install === true, 'different content under a used id gets a new id' );
    const byHash = resolvePackageFileId( 'abc', 'h2', { status: 'ok', hash: 'h1', fileId: 'abc' }, () => 'other', () => false, createId );
    expectThat( byHash.fileId === 'other' && byHash.install === false, 'content already stored under another id is reused' );
    const missing = resolvePackageFileId( 'abc', 'h2', { status: 'missing', hash: null, fileId: 'abc' }, () => null, () => false, createId );
    expectThat( missing.fileId === 'abc' && missing.install === true, 'a record whose file is gone is restored' );
    const collision = resolvePackageFileId( 'abc', 'h2', { status: 'ok', hash: 'h1', fileId: 'abc' }, () => null, id => id === 'new1', createId );
    expectThat( collision.fileId === 'new2', 'a new id that is already used is skipped' );

    // The file store.
    await new Promise( resolve => setTimeout( resolve, 200 ) );
    const store = new FilesDatabaseStore();
    const toPackageFile = ( fileId, fileName, buffer ) => ( { fileId: fileId, fileName: fileName, contents: buffer.toString( 'base64' ) } );
    const recordFor = fileId => store.getAudioFiles().find( f => f.fileId === fileId );

    // A mislabelled sound (MP3 data named .wav) installs, because the content decides.
    const mislabelledId = store.importPackageFile( toPackageFile( 'mislabelled', 'ding.wav', mp3Data ) );
    expectThat( mislabelledId === 'mislabelled' && recordFor( mislabelledId )?.packageImport === true, 'an MP3 named .wav installs from a package and is marked as a package import' );

    // Limits apply to package sounds.
    let oversizeError = null;
    try {
        store.importPackageFile( toPackageFile( 'big', 'big.ogg', oversize ) );
    } catch ( error ) {
        oversizeError = error;
    }
    expectThat( oversizeError !== null && recordFor( 'big' ) === undefined, 'an oversized package sound is refused and not stored' );

    let textError = null;
    try {
        store.importPackageFile( toPackageFile( 'text', 'note.mp3', textData ) );
    } catch ( error ) {
        textError = error;
    }
    expectThat( textError !== null && recordFor( 'text' ) === undefined, 'a package sound that is not audio is refused' );

    // Sounds the user adds are marked as theirs.
    const userId = store.storeFile( oggData, 'mine.ogg' );
    expectThat( recordFor( userId )?.packageImport === false, 'a sound the user adds is marked packageImport false' );

    // GINA imports are not limited by size, extension or content.
    const ginaFolder = path.join( workFolder, 'gina' );
    fs.mkdirSync( ginaFolder );
    const bigGinaPath = path.join( ginaFolder, 'big.wav' );
    fs.writeFileSync( bigGinaPath, padded( 'RIFF', soundShareLimits.maxSoundBytes + 1024 ) );
    const bigGinaId = store.storeFileByName( bigGinaPath );
    expectThat( bigGinaId !== undefined && recordFor( bigGinaId )?.packageImport === false, 'a GINA sound over 5 MB is imported and marked packageImport false' );
    const oddGinaPath = path.join( ginaFolder, 'odd.dat' );
    fs.writeFileSync( oddGinaPath, textData );
    const oddGinaId = store.storeFileByName( oddGinaPath );
    expectThat( oddGinaId !== undefined && fs.existsSync( recordFor( oddGinaId ).physicalName ), 'a GINA file with another extension and no audio signature is still imported' );
    expectThat( store.storeFileByName( path.join( ginaFolder, 'missing.wav' ) ) === undefined, 'a GINA file that does not exist is skipped' );

    // Reusing a user's sound does not make the package its owner.
    const reusedId = store.importPackageFile( toPackageFile( userId, 'mine.ogg', oggData ) );
    expectThat( reusedId === userId && recordFor( userId )?.packageImport === false, 'a package that reuses the same sound does not claim it' );

    // A record written by an older version has no packageImport value and counts as the user's own.
    const legacyId = store.storeFile( padded( 'OggS', 80 ), 'legacy.ogg' );
    delete recordFor( legacyId ).packageImport;
    store.deletePackageFile( legacyId );
    expectThat( recordFor( legacyId ) !== undefined, 'a file with no packageImport value is not deleted on uninstall' );
    const legacyReuse = store.importPackageFile( toPackageFile( legacyId, 'legacy.ogg', padded( 'OggS', 80 ) ) );
    store.deletePackageFile( legacyReuse );
    expectThat( recordFor( legacyId ) !== undefined, 'a package that reuses a legacy file does not make it deletable' );

    // Uninstall deletes only the files a package import created.
    store.deletePackageFile( userId );
    expectThat( recordFor( userId ) !== undefined, 'a file the user added is not deleted on uninstall' );
    store.deletePackageFile( bigGinaId );
    expectThat( recordFor( bigGinaId ) !== undefined, 'a GINA sound is not deleted on uninstall' );
    const physicalName = recordFor( mislabelledId ).physicalName;
    store.deletePackageFile( mislabelledId );
    expectThat( recordFor( mislabelledId ) === undefined && !fs.existsSync( physicalName ), 'a file a package import created is deleted on uninstall' );

    expectThat( hashFileData( mp3Data ) === hashFileData( Buffer.from( mp3Data ) ), 'the hash depends on content only' );

} finally {
    fs.rmSync( workFolder, { recursive: true, force: true } );
}

if ( problems.length > 0 ) {
    problems.forEach( problem => console.error( `FAIL: ${problem}` ) );
    console.error( `sound-share-check: ${problems.length} of ${checkCount} checks failed.` );
    process.exit( 1 );
}

console.log( `sound-share-check: ${checkCount} of ${checkCount} checks passed.` );
process.exit( 0 );
