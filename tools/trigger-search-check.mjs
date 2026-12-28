/**
 * Fails when the search of the Triggers tab does not work as designed: a word in a comment or
 * another field, several words, letter case, special characters, the order of the results, the
 * folder filter with the fuzzy fallback, a typing mistake, and no changes to the stored
 * triggers. All triggers here are made up.
 *
 * Run from the repository root: node tools/trigger-search-check.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const { getTriggersWithinScoreLimit, searchTriggersByTerm } = require(
    path.join( repositoryRoot, 'src/electron/utilities/trigger-search.js' ) );

const triggers = [
    {
        triggerId: 'idChainHeal00001', folderId: 'raid', name: 'Complete Heal chain', comments: 'Call this for the TANK.',
        capturePhrases: [ { phrase: '^Soandso begins to cast a spell\\.$' } ], actions: [ { displayText: 'Heal {S} (now)' } ],
    },
    {
        triggerId: 'idRampage000002', folderId: 'raid', name: 'Rampage warning', comments: null,
        capturePhrases: [ { phrase: 'goes on a RAMPAGE' } ], actions: [ { endedSpeakPhrase: 'move away' } ],
    },
    {
        triggerId: 'idTankDead000003', folderId: 'group', name: 'Tank down', comments: 'Soandso only',
        capturePhrases: [], actions: null,
    },
    { triggerId: 'idBare0000000004', folderId: 'group', name: 'Charm break' },
];
const storedCopy = JSON.stringify( triggers );

/**
 * Each case gives a term, the selected folders and the names that must come back, in order.
 */
const cases = [
    { name: 'word in comment, name match first', term: 'tank', expected: [ 'Tank down', 'Complete Heal chain' ] },
    { name: 'letter case', term: 'TaNk DoWn', expected: [ 'Tank down' ] },
    { name: 'several words in different fields', term: 'chain tank', expected: [ 'Complete Heal chain' ] },
    { name: 'spaces around the words', term: '  charm   break ', expected: [ 'Charm break' ] },
    { name: 'stored order in one group', term: 'soandso', expected: [ 'Complete Heal chain', 'Tank down' ] },
    { name: 'text in a later action field', term: 'move away', expected: [ 'Rampage warning' ] },
    { name: 'braces', term: '{s}', expected: [ 'Complete Heal chain' ] },
    { name: 'parentheses', term: '(now)', expected: [ 'Complete Heal chain' ] },
    { name: 'caret', term: '^soandso', expected: [ 'Complete Heal chain' ] },
    { name: 'dot and dollar', term: '\\.$', expected: [ 'Complete Heal chain' ] },
    { name: 'whole id', term: 'idBare0000000004', expected: [ 'Charm break' ] },
    { name: 'typing mistake', term: 'rampge', expected: [ 'Rampage warning' ] },
    { name: 'folder filter', term: 'tank', folderIds: [ 'raid' ], expected: [ 'Complete Heal chain' ] },
    { name: 'empty folder list means all', term: 'charm', folderIds: [], expected: [ 'Charm break' ] },
    { name: 'match in a hidden folder keeps the fallback', term: 'rampge', folderIds: [ 'raid' ], expected: [ 'Rampage warning' ] },
];










let failureCount = 0;

/**
 * Records a failure when the condition is false.
 *
 * @param {string} caseName The name of the case.
 * @param {boolean} isCorrect Whether the case passed.
 * @param {string} details What the code returned.
 */
function expectCase( caseName, isCorrect, details ) {
    if ( !isCorrect ) {
        failureCount++;
        console.error( `FAIL ${caseName}: ${details}` );
    }
}










for ( const testCase of cases ) {
    const names = searchTriggersByTerm( triggers, testCase.term, testCase.folderIds ).map( trigger => trigger.name );
    expectCase( testCase.name, JSON.stringify( names ) === JSON.stringify( testCase.expected ), JSON.stringify( names ) );
}

// The exact match "Tank heal" is in a hidden folder, so the similar trigger must still show.
const hiddenExact = [
    { triggerId: 'a', folderId: 'shown', name: 'Rampage warning' },
    { triggerId: 'b', folderId: 'hidden', name: 'Rampge note' },
];
const fallbackNames = searchTriggersByTerm( hiddenExact, 'rampge', [ 'shown' ] ).map( trigger => trigger.name );
expectCase( 'hidden exact match does not block the fallback', fallbackNames.join() === 'Rampage warning', fallbackNames.join() );

const withinLimit = getTriggersWithinScoreLimit( [ { item: triggers[ 0 ], score: 0.2 }, { item: triggers[ 1 ], score: 0.9 } ], 0.85 );
expectCase( 'score limit', withinLimit.length === 1 && withinLimit[ 0 ] === triggers[ 0 ], String( withinLimit.length ) );
expectCase( 'stored triggers do not change', JSON.stringify( triggers ) === storedCopy, JSON.stringify( triggers ) );

if ( failureCount > 0 ) {
    console.error( `${failureCount} cases failed.` );
    process.exit( 1 );
}

console.log( 'Trigger search check passed.' );
