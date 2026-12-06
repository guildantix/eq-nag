// Checks how stored variables (${Name}) are expanded in trigger phrases
// (src/electron/utilities/string.js).
//
//   node tools/perf/stored-variable-check.mjs
//       Runs the cases below and prints one line per failure.  Exits with 1 if any failed.

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire( import.meta.url );
const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const StringUtilities = require( path.join( root, 'src/electron/utilities/string.js' ) );

let failures = 0;
let checks = 0;

/**
 * Counts one check and prints a line if it failed.
 *
 * @param {boolean} condition Whether the check passed.
 * @param {string} label What the check was about, shown on failure.
 */
function check( condition, label ) {
    checks++;
    if ( !condition ) {
        failures++;
        console.log( `FAIL: ${label}` );
    }
}










/**
 * Tells whether two values are equal when written as JSON.
 *
 * @param {any} first The first value.
 * @param {any} second The second value.
 * @returns {boolean}
 */
function same( first, second ) {
    return JSON.stringify( first ) === JSON.stringify( second );
}










/**
 * Tells whether a regex phrase matches a log line the way the log watcher decides it: the
 * pattern must match and every stored variable it used must pass its validator.
 *
 * @param {string} phrase The regex phrase, with ${Name} variables.
 * @param {Record<string, any>} storedVariables The stored variables.
 * @param {string} line The log line, without its timestamp.
 * @returns {boolean}
 */
function regexPhraseMatches( phrase, storedVariables, line ) {
    const conditional = StringUtilities.parseStoredVariablesToRegexConditional( phrase, storedVariables );
    const result = new RegExp( conditional.value ).exec( line );
    if ( !result ) {
        return false;
    }
    return conditional.operations.every( operation => operation.validatorFn( result, storedVariables ) );
}

// ---- Plain phrases: every combination of stored values ----

const expand = ( phrase, storedVariables ) => StringUtilities.parseStoredVariablesToLiteralArray( phrase, storedVariables );

check( same( expand( '${Target} hits you', { Target: [ 'Soandso' ] } ), [ 'Soandso hits you' ] ), 'plain: single value' );
check( same( expand( '${Target} hits you', { Target: [ 'Soandso', 'Someone', 'Another' ] } ),
    [ 'Soandso hits you', 'Someone hits you', 'Another hits you' ] ), 'plain: many values, none skipped' );
check( same( expand( '${Target} casts ${Spell}.', { Target: [ 'Soandso', 'Someone' ], Spell: [ 'Minor Shielding' ] } ),
    [ 'Soandso casts Minor Shielding.', 'Someone casts Minor Shielding.' ] ), 'plain: two variables' );
check( expand( '${Target} casts ${Spell}.', { Target: [ 'a', 'b', 'c' ], Spell: [ 'x', 'y' ] } ).length === 6, 'plain: two variables, every pair' );
check( same( expand( '${Target} and ${Target}', { Target: [ 'Soandso', 'Someone' ] } ), [ 'Soandso and Soandso', 'Someone and Someone' ] ),
    'plain: a repeated variable takes the same value both times' );
check( same( expand( '${Target} x', { Target: [ '', 'Soandso' ] } ), [ 'Soandso x' ] ), 'plain: an empty value is skipped' );
check( same( expand( '${Target} x', { Target: [ '' ] } ), [] ), 'plain: only an empty value gives nothing' );
check( same( expand( '${Target} x', { Target: [ 5, null, undefined, 'Soandso' ] } ), [ 'Soandso x' ] ), 'plain: non-text values are skipped' );
check( same( expand( '${Target} x', { Target: [ 'Soandso', 'Soandso' ] } ), [ 'Soandso x' ] ), 'plain: duplicate values give one literal' );
check( same( expand( '${Target} x', {} ), [] ), 'plain: missing variable gives nothing' );
check( same( expand( '${Target} x', { Target: [] } ), [] ), 'plain: variable without values gives nothing' );
check( same( expand( 'no variables here', {} ), [ 'no variables here' ] ), 'plain: no variables' );
check( same( expand( 'broken ${ here', {} ), [ 'broken ${ here' ] ), 'plain: unclosed variable is text' );
check( same( expand( '${A}${B}', { A: [ 'a' ], B: [ 'b' ] } ), [ 'ab' ] ), 'plain: adjacent variables' );
check( same( expand( '${Target} hits', { Target: [ 'a.b*c|d (pet)' ] } ), [ 'a.b*c|d (pet) hits' ] ), 'plain: metacharacters stay as written' );
check( same( expand( '${Two Words}!', { 'Two Words': [ 'x y' ] } ), [ 'x y!' ] ), 'plain: name with a space' );
check( same( expand( '${Target}', { Target: [ 'Soandso' ] } ), [ 'Soandso' ] ), 'plain: only a variable' );
check( same( StringUtilities.getStoredVariableNames( '${A} and ${B} and ${A}' ), [ 'A', 'B' ] ), 'names: distinct, in order' );
check( same( StringUtilities.getStoredVariableNames( 'plain' ), [] ), 'names: none' );

const manyValues = Array.from( { length: 40 }, ( _, valueIndex ) => `Name${valueIndex}` );
let capCalls = 0;
const capped = StringUtilities.parseStoredVariablesToLiteralArray( '${A} ${B}', { A: manyValues, B: manyValues }, () => capCalls++ );
check( capped.length === StringUtilities.maximumStoredVariableLiteralCount, 'cap: stops at the maximum' );
check( capCalls === 1, 'cap: reported once' );
capCalls = 0;
StringUtilities.parseStoredVariablesToLiteralArray( '${A}', { A: manyValues }, () => capCalls++ );
check( capCalls === 0, 'cap: not reported under the maximum' );

// ---- Regex phrases: several variables, a repeated variable ----

const regexVariables = { Target: [ 'Soandso' ], Spell: [ 'Minor Shielding' ], Many: [ 'Aaa', 'Bbb', 'Ccc' ] };

check( regexPhraseMatches( '^${Target} hits (.+)$', regexVariables, 'Soandso hits you' ), 'regex: single value' );
check( !regexPhraseMatches( '^${Target} hits (.+)$', regexVariables, 'Someone hits you' ), 'regex: other text does not match' );
check( regexPhraseMatches( '^${Target} casts ${Spell}\\.$', regexVariables, 'Soandso casts Minor Shielding.' ), 'regex: two variables' );
check( !regexPhraseMatches( '^${Target} casts ${Spell}\\.$', regexVariables, 'Soandso casts Other.' ), 'regex: two variables, wrong second' );
check( regexPhraseMatches( '^${Many} hits', regexVariables, 'Ccc hits you' ), 'regex: many values' );
check( regexPhraseMatches( '^${Target} and ${Target}$', regexVariables, 'Soandso and Soandso' ), 'regex: repeated variable' );
check( !regexPhraseMatches( '^${Target} and ${Target}$', regexVariables, 'Soandso and Other' ), 'regex: repeated variable must repeat the text' );
check( regexPhraseMatches( '^${Many} x ${Target} y ${Many}$', regexVariables, 'Aaa x Soandso y Aaa' ), 'regex: repeated variable around another' );
check( !regexPhraseMatches( '^${Many} x ${Target} y ${Many}$', regexVariables, 'Aaa x Soandso y Bbb' ), 'regex: repeated variable with another value' );
check( !regexPhraseMatches( '^${Missing} x$', regexVariables, 'anything x' ), 'regex: a variable with no value does not match' );

// ---- Regex phrases: variables in different alternation branches ----

const branchVariables = { First: [ 'ab', 'a' ], Second: [ 'cd' ] };

check( regexPhraseMatches( '(${First}|${Second}) hits', branchVariables, 'ab hits' ), 'branch: group, first variable' );
check( !regexPhraseMatches( '(${First}|${Second}) hits', branchVariables, 'zz hits' ), 'branch: group, neither' );
check( regexPhraseMatches( '^(?:${First}|${Second}) hits Bob', branchVariables, 'a hits Bob' ), 'branch: non-capturing group' );
check( regexPhraseMatches( '${First} hits|${Second} dies', branchVariables, 'ab hits' ), 'branch: top level, first' );
check( regexPhraseMatches( '${First} hits|${Second} dies', branchVariables, 'cd dies' ), 'branch: top level, second' );
check( !regexPhraseMatches( '${First} hits|${Second} dies', branchVariables, 'cd hits' ), 'branch: top level, wrong ending' );
check( regexPhraseMatches( '^${First}|${Second}$', branchVariables, 'ab and more' ), 'branch: anchors, first' );

console.log( `${checks - failures} of ${checks} checks passed.` );
process.exit( failures > 0 ? 1 : 0 );
