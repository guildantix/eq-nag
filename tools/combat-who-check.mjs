/**
 * Fails when the combat parser handles /who lines wrongly: a normal or raid /who line must
 * verify the player with level and class, and an anonymous line must verify the player without
 * erasing a level or class that Nag already knows. Without this check, players who use /anon
 * can be counted as NPCs in Combat Statistics, or lose their class.
 *
 * Run from the repository root: node tools/combat-who-check.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );

// The parser needs Electron's ipcRenderer, which does not exist in plain Node.
const electronStub = { ipcRenderer: { on: () => { }, send: () => { }, invoke: () => new Promise( () => { } ) } };
const electronPath = require.resolve( 'electron' );
require.cache[ electronPath ] = { id: electronPath, filename: electronPath, loaded: true, exports: electronStub };

const { CombatParser } = require( path.join( repositoryRoot, 'src/electron/utilities/combat-parser.js' ) );

let failureCount = 0;
let checkCount = 0;










/**
 * Records one check and prints a line for each failure.
 *
 * @param {string} name What the check proves.
 * @param {boolean} passed True when the result is as expected.
 */
function check( name, passed ) {
    checkCount++;
    if ( passed !== true ) {
        failureCount++;
        console.error( `FAIL: ${name}` );
    }
}










/**
 * Builds a parser, feeds it the given log lines and returns it.
 *
 * @param {string[]} lines The log lines, without timestamp.
 * @param {Record<string, { level: number, className: string, raceName: string }>} knownPlayers
 *        Player information that Nag knows before the lines arrive.
 * @returns {CombatParser} The parser after it read the lines.
 */
function readLines( lines, knownPlayers ) {
    const parser = new CombatParser( 'Soandso', 'TestServer' );
    parser._myCharacters = [];
    Object.assign( parser._playerInfos, knownPlayers ?? {} );
    parser._updateEntityVerifications( lines, 'Soandso' );
    return parser;
}





const normalParser = readLines( [ '[130 Entrancer (Enchanter)] Bob (Gnome) <Some Guild> ZONE: Some zone (somewhere)' ] );
check( 'normal /who verifies the player', normalParser._verifiedPlayers.includes( 'Bob' ) );
check( 'normal /who keeps level', normalParser._playerInfos.Bob.level === 130 );
check( 'normal /who keeps class', normalParser._playerInfos.Bob.className === 'Enchanter' );
check( 'normal /who keeps race', normalParser._playerInfos.Bob.raceName === 'Gnome' );

const raidParser = readLines( [ '[60 Warlord (Warrior)] Ann (Group: 3)' ] );
check( 'raid /who verifies the player', raidParser._verifiedPlayers.includes( 'Ann' ) );
check( 'raid /who keeps class', raidParser._playerInfos.Ann.className === 'Warrior' );

const anonymousGuildParser = readLines( [ '[ANONYMOUS] Xyzzy <Some Guild>' ] );
check( 'anonymous /who with guild verifies the player', anonymousGuildParser._verifiedPlayers.includes( 'Xyzzy' ) );
check( 'anonymous /who creates unknown class', anonymousGuildParser._playerInfos.Xyzzy.className === '' );
check( 'anonymous /who creates unknown level', anonymousGuildParser._playerInfos.Xyzzy.level === 0 );

const anonymousPlainParser = readLines( [ '[ANONYMOUS] Xyzzy' ] );
check( 'anonymous /who without guild verifies the player', anonymousPlainParser._verifiedPlayers.includes( 'Xyzzy' ) );

const anonymousRaceParser = readLines( [ '[ANONYMOUS] Xyzzy (Gnome) <Some Guild> ZONE: Some zone (somewhere)' ] );
check( 'anonymous /who with race verifies the player', anonymousRaceParser._verifiedPlayers.includes( 'Xyzzy' ) );

const anonymousRaidParser = readLines( [ '[ANONYMOUS] Xyzzy (Group: 1)' ] );
check( 'anonymous raid /who verifies the player', anonymousRaidParser._verifiedPlayers.includes( 'Xyzzy' ) );

const offlineParser = readLines( [ 'OFFLINEMODE[ANONYMOUS] Xyzzy <Some Guild>' ] );
check( 'anonymous /who with offline prefix verifies the player', offlineParser._verifiedPlayers.includes( 'Xyzzy' ) );

const knownInfo = { level: 120, className: 'Wizard', raceName: 'Dark Elf' };
const knownParser = readLines( [ '[ANONYMOUS] Xyzzy <Some Guild>' ], { Xyzzy: { ...knownInfo } } );
check( 'known player stays verified', knownParser._verifiedPlayers.includes( 'Xyzzy' ) );
check( 'known player keeps class', knownParser._playerInfos.Xyzzy.className === 'Wizard' );
check( 'known player keeps level', knownParser._playerInfos.Xyzzy.level === 120 );
check( 'known player keeps race', knownParser._playerInfos.Xyzzy.raceName === 'Dark Elf' );

const npcParser = new CombatParser( 'Soandso', 'TestServer' );
npcParser._myCharacters = [];
npcParser._encounterStats = { npcs: [ 'Xyzzy', 'a rat' ] };
npcParser._updateEntityVerifications( [ '[ANONYMOUS] Xyzzy <Some Guild>' ], 'Soandso' );
check( 'anonymous player leaves the NPC list', npcParser._encounterStats.npcs.join( ',' ) === 'a rat' );

const sayParser = readLines( [ 'Soandso says, \'[ANONYMOUS] Xyzzy\'' ] );
check( 'chat text does not verify a player', sayParser._verifiedPlayers.includes( 'Xyzzy' ) === false );

const digitParser = readLines( [ '[ANONYMOUS] Xyzzy2 <Some Guild>', '[ANONYMOUS] xyzzy <Some Guild>' ] );
check( 'name with digit does not verify', digitParser._verifiedPlayers.includes( 'Xyzzy2' ) === false );
check( 'lowercase name does not verify', digitParser._verifiedPlayers.includes( 'xyzzy' ) === false );
check( 'bad names create no player information', Object.keys( digitParser._playerInfos ).length === 0 );

console.log( `${checkCount - failureCount} of ${checkCount} checks passed.` );
process.exit( failureCount === 0 ? 0 : 1 );
