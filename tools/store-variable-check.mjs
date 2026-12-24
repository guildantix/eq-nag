/**
 * Fails when the Store Variable action does not pick or keep its value as designed: the old
 * "first capture group" behavior with an empty value text, the rendered value text, the empty
 * render that stores nothing, the replace and append modes, and untrusted field types from a
 * shared trigger. The old behavior is rebuilt in this script and must fail the new cases, so
 * the cases prove they test something.
 *
 * Run from the repository root: node tools/store-variable-check.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const StringUtilities = require( path.join( repositoryRoot, 'src/electron/utilities/string.js' ) );
const { shouldReplaceValue, pickValueToStore } = require(
    path.join( repositoryRoot, 'src/electron/utilities/store-variable-value.js' ) );

/**
 * Renders a value text like the log watcher does for the Clipboard action, with no stored
 * variables, condition results or counters.
 *
 * @param {RegExpExecArray} matchResult The regular expression result of the phrase.
 * @param {string} text The text with placeholders.
 * @returns {string}
 */
function renderLikeLogWatcher( matchResult, text ) {
    let renderedText = StringUtilities.parseShortCodeValuesToLiteral(
        text, 'Soandso', 0, matchResult.groups, matchResult.input, undefined );
    renderedText = StringUtilities.parseStoredVariablesToLiteral( renderedText, {} );
    renderedText = StringUtilities.parseConditionResultsToLiteral( renderedText, {} );
    renderedText = StringUtilities.parseMatchesToLiteral( renderedText, matchResult, 0 );
    return StringUtilities.parseCountersToLiteral( renderedText, {} );
}










/**
 * The behavior before this feature: first capture group, always append, fields ignored.
 *
 * @param {Record<string, string[]>} store The stored variables, changed in place.
 * @param {RegExpExecArray} matchResult The regular expression result of the phrase.
 * @param {any} action The Store Variable action.
 */
function storeWithOldCode( store, matchResult, action ) {
    const value = matchResult.length === 1 ? matchResult[ 0 ] : matchResult[ 1 ];
    store[ action.variableName ] = store[ action.variableName ] ?? [];
    store[ action.variableName ].push( value );
}










/**
 * The new behavior, with the same saving rule as saveVariable in the log watcher.
 *
 * @param {Record<string, string[]>} store The stored variables, changed in place.
 * @param {RegExpExecArray} matchResult The regular expression result of the phrase.
 * @param {any} action The Store Variable action.
 */
function storeWithNewCode( store, matchResult, action ) {
    const picked = pickValueToStore( matchResult, action, text => renderLikeLogWatcher( matchResult, text ) );

    if ( !picked.shouldStore ) {
        return;
    }

    if ( shouldReplaceValue( action ) ) {
        store[ action.variableName ] = [ picked.value ];
    } else {
        store[ action.variableName ] = store[ action.variableName ] ?? [];
        store[ action.variableName ].push( picked.value );
    }
}










const twoGroups = /^(?<S1>\w+) hits (?<target>\w+)(?<S2>!)?/;
const oneElement = /^Soandso hits/;
const optionalGroup = /^Soandso hits( (?<target>\w+))?/;
const emptyGroup = /^Soandso hits(?<S2>\w*)/;

/**
 * Each case runs its matches in order and compares the final store. The isLegacy cases must
 * also pass with the old code.
 */
const cases = [
    { name: 'no group: whole match', isLegacy: true, action: {}, lines: [ [ oneElement, 'Soandso hits' ] ], expected: [ 'Soandso hits' ] },
    { name: 'groups: first group', isLegacy: true, action: {}, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Bob' ] },
    { name: 'unmatched optional group stores undefined', isLegacy: true, action: {}, lines: [ [ optionalGroup, 'Soandso hits' ] ], expected: [ undefined ] },
    { name: 'blank text acts as empty', isLegacy: true, action: { storeValueText: '   ' }, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Bob' ] },
    { name: 'append twice', isLegacy: true, action: {}, lines: [ [ twoGroups, 'Bob hits Mob' ], [ twoGroups, 'Ann hits Mob' ] ], expected: [ 'Bob', 'Ann' ] },
    { name: '{S2} snippet', isLegacy: false, action: { storeValueText: '{S2}' }, lines: [ [ twoGroups, 'Bob hits Mob!' ] ], expected: [ '!' ] },
    { name: 'named group', isLegacy: false, action: { storeValueText: '${target}' }, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Mob' ] },
    { name: 'plain text', isLegacy: false, action: { storeValueText: 'Ready' }, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Ready' ] },
    { name: 'mixed text', isLegacy: false, action: { storeValueText: '{S1}:${target}' }, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Bob:Mob' ] },
    { name: 'empty render is skipped', isLegacy: false, action: { storeValueText: '{S2}' }, lines: [ [ emptyGroup, 'Soandso hits' ] ], expected: [] },
    { name: 'replace keeps newest', isLegacy: false, action: { alwaysReplaceValue: true }, lines: [ [ twoGroups, 'Bob hits Mob' ], [ twoGroups, 'Ann hits Mob' ] ], expected: [ 'Ann' ] },
    { name: 'replace with value text', isLegacy: false, action: { alwaysReplaceValue: true, storeValueText: '${target}' }, lines: [ [ twoGroups, 'Bob hits Ann' ], [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Mob' ] },
    { name: 'replace: empty render keeps old value', isLegacy: false, action: { alwaysReplaceValue: true, storeValueText: '{S2}' }, lines: [ [ twoGroups, 'Bob hits Mob!' ], [ emptyGroup, 'Soandso hits' ] ], expected: [ '!' ] },
    { name: 'number replace flag is off', isLegacy: true, action: { alwaysReplaceValue: 1 }, lines: [ [ twoGroups, 'Bob hits Mob' ], [ twoGroups, 'Ann hits Mob' ] ], expected: [ 'Bob', 'Ann' ] },
    { name: 'object replace flag is off', isLegacy: true, action: { alwaysReplaceValue: {} }, lines: [ [ twoGroups, 'Bob hits Mob' ], [ twoGroups, 'Ann hits Mob' ] ], expected: [ 'Bob', 'Ann' ] },
    { name: "'true' string replace flag is off", isLegacy: true, action: { alwaysReplaceValue: 'true' }, lines: [ [ twoGroups, 'Bob hits Mob' ], [ twoGroups, 'Ann hits Mob' ] ], expected: [ 'Bob', 'Ann' ] },
    { name: 'number value text is blank', isLegacy: true, action: { storeValueText: 5 }, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Bob' ] },
    { name: 'object value text is blank', isLegacy: true, action: { storeValueText: { a: 1 } }, lines: [ [ twoGroups, 'Bob hits Mob' ] ], expected: [ 'Bob' ] },
];

/**
 * Runs one case with the given storing function.
 *
 * @param {Function} storeFunction The code under test. It takes store, match, action.
 * @param {any} testCase The case to run.
 * @returns {boolean} True when the final stored list equals the expected list.
 */
function runCase( storeFunction, testCase ) {
    const store = {};

    for ( const [ pattern, line ] of testCase.lines ) {
        storeFunction( store, pattern.exec( line ), { variableName: 'Target', ...testCase.action } );
    }

    return JSON.stringify( store.Target ?? [] ) === JSON.stringify( testCase.expected );
}










let failureCount = 0;

for ( const testCase of cases ) {
    const newCodePasses = runCase( storeWithNewCode, testCase );
    const oldCodePasses = runCase( storeWithOldCode, testCase );
    const oldCodeIsCorrect = oldCodePasses === testCase.isLegacy;

    if ( !newCodePasses || !oldCodeIsCorrect ) {
        failureCount++;
        console.error( `FAIL ${testCase.name}: new code ${newCodePasses ? 'passes' : 'fails'}, old code ${oldCodePasses ? 'passes' : 'fails'}` );
    }
}

if ( failureCount > 0 ) {
    console.error( `${failureCount} of ${cases.length} cases failed.` );
    process.exit( 1 );
}

console.log( `Store Variable check passed (${cases.length} cases).` );
