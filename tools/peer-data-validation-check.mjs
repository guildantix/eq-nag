/**
 * Feeds the peer message validator valid, hostile and oversized messages. Valid messages shaped
 * like the ones 0.2.31 sends have to be accepted, and everything else has to be refused or
 * reduced. Runs without Electron.
 *
 * Run from the repository root: node tools/peer-data-validation-check.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const validation = require( path.join( repositoryRoot, 'src/electron/utilities/peer-data-validation.js' ) );

const senderPeerId = 'peer-sender-1';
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
 * Parses a message object the way the connection does: as JSON text.
 *
 * @returns {object | undefined} The clean message, or undefined when it was dropped.
 *
 * @param {any} message The message to send.
 * @param {string[]} [reasons] Receives the reasons reported for the message.
 */
function parseMessage( message, reasons ) {
    const reportDrop = reasons === undefined ? undefined : ( reason, details ) => reasons.push( `${reason} | ${details}` );

    return validation.parsePeerMessage( JSON.stringify( message ), senderPeerId, reportDrop );
}










// Ids.
expectThat( validation.cleanPeerId( 'abcd1234' ) === 'abcd1234', 'plain id accepted' );
expectThat( validation.cleanPeerId( '{3F2504E0-4F89-11D3-9A0C-0305E82C3301}' ) !== undefined, 'guid with braces accepted' );
expectThat( validation.cleanPeerId( 'Zm9v+YmFy/Zg==' ) !== undefined, 'base64 id accepted' );
expectThat( validation.cleanPeerId( 'a b' ) === undefined, 'id with a space refused' );
expectThat( validation.cleanPeerId( 'a%2e%2e' ) === undefined, 'id with a percent sign refused' );
expectThat( validation.cleanPeerId( 'a/../b' ) === undefined, 'id with dot segments refused' );
expectThat( validation.cleanPeerId( 'a\\b' ) === undefined, 'id with a backslash refused' );
expectThat( validation.cleanPeerId( '<b>' ) === undefined, 'id with markup refused' );
expectThat( validation.cleanPeerId( '' ) === undefined, 'empty id refused' );
expectThat( validation.cleanPeerId( 'x'.repeat( 129 ) ) === undefined, 'long id refused' );
expectThat( validation.cleanPeerId( 12 ) === undefined, 'number id refused' );
expectThat( validation.cleanPeerId( '__proto__' ) === undefined, '__proto__ id refused' );
expectThat( validation.cleanPeerId( 'constructor' ) === undefined, 'constructor id refused' );

// Names.
expectThat( validation.cleanPeerName( 'Soandso' ) === 'Soandso', 'plain name accepted' );
expectThat( validation.cleanPeerName( 'Soandso`s pet' ) === 'Soandso`s pet', 'pet name kept' );
expectThat( validation.cleanPeerName( 'Soandso<b>' ) === 'Soandsob', 'markup removed from a name' );
expectThat( validation.cleanPeerName( '..\\..\\Soandso' ) === 'Soandso', 'path characters removed from a name' );
expectThat( validation.cleanPeerName( '__proto__' ) === undefined, '__proto__ name refused' );
expectThat( validation.cleanPeerName( 'constructor' ) === undefined, 'constructor name refused' );
expectThat( validation.cleanPeerName( 'hasOwnProperty' ) === undefined, 'hasOwnProperty name refused' );
expectThat( validation.cleanPeerName( '<>' ) === undefined, 'name empty after cleaning refused' );
expectThat( validation.cleanPeerName( { name: 'x' } ) === undefined, 'object name refused' );
expectThat( validation.cleanPeerName( 'x'.repeat( 500 ) ).length === 64, 'long name cut to 64' );

// File names.
const safeFileName = validation.toSafeFileNamePart( '..\\..\\Soandso/x.txt' );
expectThat( !safeFileName.includes( '..' ) && !safeFileName.includes( '\\' ) && !safeFileName.includes( '/' ), 'path separators removed from a file name' );
expectThat( validation.toSafeFileNamePart( 'CON' ) === '_CON', 'reserved name CON prefixed' );
expectThat( validation.toSafeFileNamePart( 'lpt1' ) === '_lpt1', 'reserved name lpt1 prefixed' );
expectThat( validation.toSafeFileNamePart( 'CONSOLE' ) === 'CONSOLE', 'name that only starts like a reserved name kept' );
expectThat( validation.toSafeFileNamePart( '' ) === 'Unknown', 'empty file name replaced' );
expectThat( validation.toSafeFileNamePart( '...' ) === 'Unknown', 'dots only file name replaced' );
expectThat( validation.resolveInsideFolder( 'C:\\Soandso\\folder', '..\\other.txt' ) === undefined, 'file outside the folder refused' );
expectThat( validation.resolveInsideFolder( 'C:\\Soandso\\folder', 'other.txt' ) !== undefined, 'file inside the folder accepted' );

// Valid messages shaped like 0.2.31 sends them.
const handshake = parseMessage( {
    type: 'handshake',
    timestamp: new Date(),
    message: 'Hello from peer',
    payload: { version: '0.1.2', peerId: 'someone-else', characterName: 'Soandso', serverName: 'Example Server' },
} );
expectThat( handshake !== undefined && handshake.type === 'handshake', 'handshake accepted' );
expectThat( handshake?.payload.characterName === 'Soandso' && handshake?.payload.serverName === 'Example Server', 'handshake names unchanged' );
expectThat( handshake?.payload.peerId === senderPeerId, 'handshake sender is the connection peer id, not the claimed one' );

const characterChange = parseMessage( {
    type: 'character',
    payload: { version: '0.1.2', peerId: 'x', characterName: 'Soandso', serverName: 'Example Server' },
} );
expectThat( characterChange?.type === 'character', 'character change accepted' );

const disconnect = parseMessage( { type: 'disconnect', timestamp: new Date(), message: 'Goodbye', payload: { version: '0.1.2', peerId: 'someone-else' } } );
expectThat( disconnect?.type === 'disconnect' && disconnect.payload.peerId === senderPeerId, 'disconnect accepted with the connection peer id' );

const chat = parseMessage( { type: 'message', message: 'hello' } );
expectThat( chat?.message === 'hello', 'chat message accepted unchanged' );
expectThat( parseMessage( { type: 'message', message: 'x'.repeat( 600 ) } )?.message.length === 500, 'long chat message cut to 500' );

const petEntry = { name: 'Soandso`s pet', npcName: 'Big Mob', dps: 10, hps: 0, damage: 100, healing: 0, time: 10, start: new Date(), end: new Date(), pets: [] };
const outgoingEntry = { name: 'Soandso', npcName: 'Big Mob', dps: 50, hps: 1, damage: 500, healing: 10, time: 10, start: new Date(), end: new Date(), class: 'Warrior', pets: [ petEntry ] };
const statistics = parseMessage( {
    type: 'combatStatistics',
    payload: {
        version: '0.1.2',
        characterName: 'Soandso',
        timestamp: new Date(),
        encounterId: 'encounter-1',
        encounterStats: {
            name: 'Soandso',
            class: 'Warrior',
            playerDpsOutgoing: [ outgoingEntry ],
            playerDpsIncoming: [ { name: 'Big Mob', otherPlayerName: 'Soandso', damage: 20, time: 10, pets: [] } ],
            encounterStart: new Date(),
            lastEncounterEvent: new Date(),
        },
    },
} );
const outgoing = statistics?.payload.encounterStats.playerDpsOutgoing[ 0 ];
expectThat( statistics?.type === 'combatStatistics', 'PlayerEncounterStats accepted' );
expectThat( outgoing?.name === 'Soandso' && outgoing.npcName === 'Big Mob' && outgoing.damage === 500 && outgoing.dps === 50, 'PlayerDps values unchanged' );
expectThat( outgoing?.pets[ 0 ]?.name === 'Soandso`s pet' && outgoing.pets[ 0 ].damage === 100, 'PetDps values unchanged' );
expectThat( statistics?.payload.encounterStats.playerDpsIncoming[ 0 ]?.otherPlayerName === 'Soandso', 'incoming otherPlayerName unchanged' );

const encounter = parseMessage( {
    type: 'encounter',
    payload: { version: '0.1.2', characterName: 'Soandso', encounterId: 'encounter-1', npcs: [ 'Big Mob' ], logs: [ '[Mon Jan 01 12:00:00 2024] You slash Big Mob for 5 points of damage.' ] },
} );
expectThat( encounter?.payload.npcs[ 0 ] === 'Big Mob' && encounter.payload.logs.length === 1, 'encounter accepted unchanged' );

// Hostile messages.
expectThat( validation.parsePeerMessage( '{"type":"handshake","payload":{"__proto__":{"characterName":"Soandso"}}}', senderPeerId ) === undefined, 'prototype key message refused' );
expectThat( ( {} ).characterName === undefined, 'Object.prototype not polluted' );
expectThat( parseMessage( { type: 'unknown' } ) === undefined, 'unknown type refused' );
expectThat( validation.parsePeerMessage( '[]', senderPeerId ) === undefined, 'array message refused' );
expectThat( validation.parsePeerMessage( 'not json', senderPeerId ) === undefined, 'broken JSON refused' );
expectThat( validation.parsePeerMessage( '{"type":["message"],"message":"x"}', senderPeerId ) === undefined, 'type as an array refused' );
expectThat( parseMessage( { type: 'handshake', payload: { characterName: '<>', serverName: 'x' } } ) === undefined, 'handshake without a usable name refused' );
expectThat( parseMessage( { type: 'encounter', payload: { encounterId: 'a b', logs: [ 'x' ] } } ) === undefined, 'encounter id outside the alphabet refused' );
expectThat( parseMessage( { type: 'combatStatistics', payload: { encounterId: '../x', encounterStats: {} } } ) === undefined, 'statistics id with dot segments refused' );
expectThat( parseMessage( { type: 'combatStatistics', payload: { encounterId: 'a', encounterStats: 'text' } } ) === undefined, 'statistics that are not an object refused' );

const sizeReasons = [];
const oversizedText = 'x'.repeat( validation.maxRawMessageLength + 1 );
expectThat( validation.parsePeerMessage( oversizedText, senderPeerId, ( reason, details ) => sizeReasons.push( `${reason} | ${details}` ) ) === undefined, 'oversized text message dropped' );
expectThat( validation.parsePeerMessage( Buffer.alloc( validation.maxRawMessageLength + 1 ), senderPeerId ) === undefined, 'oversized byte message dropped' );
expectThat( sizeReasons.length === 1 && sizeReasons[ 0 ].includes( 'size limit' ), 'oversized message reported with a reason' );
expectThat( !sizeReasons[ 0 ]?.includes( 'xxx' ), 'report never contains message contents' );
expectThat( validation.parsePeerMessage( Buffer.from( '{"type":"message","message":"hi"}' ), senderPeerId )?.message === 'hi', 'bytes message accepted' );

const deepNesting = '['.repeat( 100000 ) + ']'.repeat( 100000 );
const deepMessage = validation.parsePeerMessage( `{"type":"encounter","payload":{"encounterId":"a","logs":${deepNesting}}}`, senderPeerId );
expectThat( deepMessage === undefined || deepMessage.payload.logs.length === 0, 'deeply nested junk dropped or reduced to nothing' );
const nestedLogs = parseMessage( { type: 'encounter', payload: { encounterId: 'a', logs: [ [ [ 'x' ] ], { a: 1 }, null, 'kept' ] } } );
expectThat( nestedLogs?.payload.logs.length === 1 && nestedLogs.payload.logs[ 0 ] === 'kept', 'non-text log entries skipped' );

const manyLines = Array.from( { length: validation.maxLogLineCount + 5 }, () => 'line' );
const truncationReasons = [];
const truncated = parseMessage( { type: 'encounter', payload: { encounterId: 'a', logs: manyLines } }, truncationReasons );
expectThat( truncated?.payload.logs.length === validation.maxLogLineCount, 'log lines cut at the line limit' );
expectThat( truncationReasons.length === 1 && truncationReasons[ 0 ].includes( 'line limit' ), 'cut log lines reported' );

const droppedReasons = [];
parseMessage( { type: 'unknown' }, droppedReasons );
parseMessage( { type: 'handshake', payload: {} }, droppedReasons );
expectThat( droppedReasons.length === 2, 'each dropped message reported once' );

const hugeStats = parseMessage( { type: 'combatStatistics', payload: { encounterId: 'a', encounterStats: { playerDpsOutgoing: Array.from( { length: 2000 }, () => ( { name: 'Soandso', damage: 1e300 } ) ) } } } );
expectThat( hugeStats?.payload.encounterStats.playerDpsOutgoing.length === 500, 'damage entries cut to 500' );
expectThat( hugeStats?.payload.encounterStats.playerDpsOutgoing[ 0 ].damage === 1e12, 'huge damage number capped' );










if ( problems.length > 0 ) {
    console.log( `${problems.length} of ${checkCount} checks failed:` );

    for ( const problem of problems ) {
        console.log( `  FAIL ${problem}` );
    }

    process.exit( 1 );
}

console.log( `All ${checkCount} checks passed.` );
