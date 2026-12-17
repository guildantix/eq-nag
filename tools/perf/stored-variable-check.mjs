// Checks how stored variables (${Name}) and sequential values (?{key}) are used in trigger
// phrases (src/electron/utilities/string.js).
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
 * stored values are put into the pattern, the pattern must match and every stored variable
 * it used must pass its validator.
 *
 * @param {string} phrase The regex phrase, with ${Name} variables.
 * @param {Record<string, any>} storedVariables The stored variables.
 * @param {string} line The log line, without its timestamp.
 * @param {string} [flags] The regex flags, such as i for Ignore Case.
 * @returns {boolean}
 */
function regexPhraseMatches( phrase, storedVariables, line, flags ) {
    const ignoreCase = flags?.includes( 'i' ) === true;
    const conditional = StringUtilities.parseStoredVariablesToRegexConditional( phrase, ignoreCase );
    const pattern = StringUtilities.insertStoredVariableValues(
        conditional.value, conditional.operations, storedVariables, undefined, ignoreCase );
    const result = new RegExp( pattern, flags ).exec( line );
    if ( !result ) {
        return false;
    }
    return conditional.operations.every( operation => operation.validatorFn( result, storedVariables ) );
}










/**
 * Returns the stored spelling a validator sets for a variable once a regex phrase matches.
 *
 * @param {string} phrase The regex phrase, with ${Name} variables.
 * @param {Record<string, any>} storedVariables The stored variables.
 * @param {string} line The log line, without its timestamp.
 * @param {string} key The variable name.
 * @param {boolean} ignoreCase Whether the phrase ignores case.
 * @returns {string | undefined} The stored spelling, or undefined when the phrase does not match.
 */
function storedSpellingOf( phrase, storedVariables, line, key, ignoreCase ) {
    const conditional = StringUtilities.parseStoredVariablesToRegexConditional( phrase, ignoreCase );
    const pattern = StringUtilities.insertStoredVariableValues(
        conditional.value, conditional.operations, storedVariables, undefined, ignoreCase );
    const result = new RegExp( pattern, ignoreCase ? 'i' : undefined ).exec( line );
    if ( !result || !conditional.operations.every( operation => operation.validatorFn( result, storedVariables ) ) ) {
        return undefined;
    }
    return result.groups[ key ];
}










/**
 * Tells whether a sequential phrase matches a log line the way the log watcher decides it,
 * given the values earlier phrases of the sequence captured.
 *
 * @param {string} phrase The regex phrase, with ?{key} values.
 * @param {Record<string, string>} sequentialGroups The values captured so far, by key.
 * @param {string} line The log line, without its timestamp.
 * @param {boolean} [ignoreCase] Whether the phrase ignores case.
 * @returns {boolean}
 */
function sequentialPhraseMatches( phrase, sequentialGroups, line, ignoreCase ) {
    const conditional = StringUtilities.parseSequentialGroupsToRegexConditionals( phrase, ignoreCase );
    const pattern = StringUtilities.insertSequentialGroupValues(
        conditional.value, conditional.operations, sequentialGroups, ignoreCase );
    const result = new RegExp( pattern, ignoreCase ? 'i' : undefined ).exec( line );
    if ( !result ) {
        return false;
    }
    return conditional.operations.every( operation => operation.validatorFn( result, { groups: sequentialGroups } ) );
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
check( regexPhraseMatches( '(${First}|${Second}) hits', branchVariables, 'cd hits' ), 'branch: group, second variable' );
check( regexPhraseMatches( '(?<who>${First}|${Second}) hits', branchVariables, 'cd hits' ), 'branch: inside a named group' );
check( regexPhraseMatches( '^${First}|${Second}$', branchVariables, 'x cd' ), 'branch: anchors, second' );

// ---- Regex phrases: the group must hold the stored values ----

const captureVariables = {
    Mob: [ 'Mob', 'Big Mob' ],
    Pet: [ 'Soandso (pet)', 'a.b|c' ],
    One: [ 'x' ],
    Empty: [ '' ],
    Nothing: [],
};

check( regexPhraseMatches( 'hits ${Mob}', captureVariables, 'Soandso hits Big Mob' ), 'capture: trailing variable keeps the whole value' );
check( regexPhraseMatches( 'hits ${Mob}', captureVariables, 'Soandso hits Mob' ), 'capture: trailing variable, shorter value' );
check( regexPhraseMatches( '^${Mob} hits', captureVariables, 'Big Mob hits you' ), 'capture: leading variable, anchored' );
check( regexPhraseMatches( '${Mob} hits', captureVariables, 'Soandso says Big Mob hits you' ), 'capture: leading variable, unanchored' );
check( !regexPhraseMatches( '${Mob} hits', captureVariables, 'Soandso says Other hits you' ), 'capture: unanchored, other text' );
check( regexPhraseMatches( '^${Mob} and ${One}', captureVariables, 'Big Mob and x' ), 'capture: two variables' );
check( regexPhraseMatches( '^${Mob} and ${Mob}$', captureVariables, 'Mob and Mob' ), 'capture: repeated variable' );
check( !regexPhraseMatches( '^${Mob} and ${Mob}$', captureVariables, 'Mob and Big Mob' ), 'capture: repeated variable, different text' );
check( regexPhraseMatches( '^${Pet} bites', captureVariables, 'Soandso (pet) bites' ), 'capture: parentheses in a value' );
check( regexPhraseMatches( 'x ${Pet}$', captureVariables, 'x a.b|c' ), 'capture: dot and pipe in a value' );
check( !regexPhraseMatches( 'x ${Pet}$', captureVariables, 'x aXb' ), 'capture: a dot in a value is not a wildcard' );
check( !regexPhraseMatches( '^${Empty} x', captureVariables, ' x' ), 'capture: an empty value does not match' );
check( !regexPhraseMatches( '^${Nothing} x', captureVariables, 'q x' ), 'capture: no values does not match' );
check( !regexPhraseMatches( '^${Missing} x', captureVariables, 'q x' ), 'capture: unknown variable does not match' );
check( !regexPhraseMatches( '${Mob} hits', captureVariables, 'big mob hits you' ), 'capture: Ignore Case off, values stay exact' );
check( regexPhraseMatches( '${Mob} hits', captureVariables, 'big mob hits you', 'i' ), 'capture: Ignore Case on, a case variant matches' );
check( storedSpellingOf( '^${Mob} hits', { Mob: [ 'A frog' ] }, 'a frog hits you', 'Mob', true ) === 'A frog',
    'capture: Ignore Case on, returns the stored spelling' );
check( storedSpellingOf( '^${Mob} hits', { Mob: [ 'A frog', 'a frog' ] }, 'a frog hits you', 'Mob', true ) === 'a frog',
    'capture: Ignore Case on, the exact spelling wins over an earlier variant' );
check( storedSpellingOf( '^${Mob} hits', { Mob: [ 'A FROG', 'A frog' ] }, 'a frog hits you', 'Mob', true ) === 'A FROG',
    'capture: Ignore Case on, no exact spelling gives the first variant in list order' );
check( storedSpellingOf( '^${Mob} hits', { Mob: [ 'A frog' ] }, 'a frog hits you', 'Mob', false ) === undefined,
    'capture: Ignore Case off, exact only' );
check( storedSpellingOf( '^${Mob} hits', { Mob: [ 'A frog' ] }, 'A frog hits you', 'Mob', false ) === 'A frog',
    'capture: Ignore Case off, the exact spelling matches' );
check( regexPhraseMatches( '${Mob} hits', captureVariables, 'BIG big Mob hits you', 'i' ), 'capture: an exact value later in the line is found' );

const longList = { Name: Array.from( { length: 5000 }, ( _, valueIndex ) => `Some Name ${valueIndex}` ) };
check( regexPhraseMatches( '^${Name} hits', longList, 'Some Name 4999 hits you' ), 'capture: many values, the last one' );
check( regexPhraseMatches( '^${Name} hits', longList, 'Some Name 1 hits you' ), 'capture: many values, one that starts another' );
check( !regexPhraseMatches( '^${Name} hits', longList, 'Some Name 5000 hits you' ), 'capture: many values, one not stored' );

// ---- Sequential phrases: the group must hold the value captured earlier ----

check( sequentialPhraseMatches( 'Soandso hits ?{target}', { target: 'Big Mob' }, 'Soandso hits Big Mob' ), 'sequential: trailing key keeps the whole value' );
check( sequentialPhraseMatches( '^?{target} dies', { target: 'Big Mob' }, 'Big Mob dies' ), 'sequential: leading key, anchored' );
check( sequentialPhraseMatches( '?{target} dies', { target: 'Big Mob' }, 'Soandso says Big Mob dies' ), 'sequential: leading key, unanchored' );
check( !sequentialPhraseMatches( '?{target} dies', { target: 'Big Mob' }, 'Soandso says Other dies' ), 'sequential: other text does not match' );
check( sequentialPhraseMatches( '^?{first} hits ?{second}$', { first: 'Soandso', second: 'Big Mob' }, 'Soandso hits Big Mob' ), 'sequential: two keys' );
check( !sequentialPhraseMatches( '^?{first} hits ?{second}$', { first: 'Soandso', second: 'Big Mob' }, 'Big Mob hits Soandso' ), 'sequential: two keys, swapped' );
check( sequentialPhraseMatches( '^?{target} and ?{target}$', { target: 'Big Mob' }, 'Big Mob and Big Mob' ), 'sequential: repeated key' );
check( !sequentialPhraseMatches( '^?{target} and ?{target}$', { target: 'Big Mob' }, 'Big Mob and Mob' ), 'sequential: repeated key, different text' );
check( sequentialPhraseMatches( 'x ?{target}$', { target: 'a.b|c (pet)' }, 'x a.b|c (pet)' ), 'sequential: metacharacters in a value' );
check( !sequentialPhraseMatches( 'x ?{target}$', { target: 'a.b' }, 'x aXb' ), 'sequential: a dot in a value is not a wildcard' );
check( !sequentialPhraseMatches( '^?{target} dies', {}, 'Big Mob dies' ), 'sequential: no value captured yet does not match' );
check( !sequentialPhraseMatches( '^?{target} dies', { target: 'Big Mob' }, 'big mob dies' ), 'sequential: values stay exact' );
check( sequentialPhraseMatches( '^?{target} dies', { target: 'Big Mob' }, 'big mob dies', true ), 'sequential: Ignore Case on, a case variant matches' );

check( sequentialPhraseMatches( '^(?:?{first}|?{second}) dies', { first: 'ab', second: 'cd' }, 'cd dies' ), 'sequential: keys in different branches, second' );
check( sequentialPhraseMatches( '^(?:?{first}|?{second}) dies', { first: 'ab', second: 'cd' }, 'ab dies' ), 'sequential: keys in different branches, first' );
check( !sequentialPhraseMatches( '^(?:?{first}|?{second}) dies', { first: 'ab', second: 'cd' }, 'ef dies' ), 'sequential: keys in different branches, neither' );

const sequentialOperations = [ { key: 'target' }, { key: 'other' } ];
check( StringUtilities.getSequentialGroupsVersionKey( sequentialOperations, { target: 'a' } )
    !== StringUtilities.getSequentialGroupsVersionKey( sequentialOperations, { target: 'b' } ), 'version key: changes with a captured value' );
check( StringUtilities.getSequentialGroupsVersionKey( sequentialOperations, { target: 'a' } )
    === StringUtilities.getSequentialGroupsVersionKey( sequentialOperations, { target: 'a', unrelated: 'z' } ), 'version key: ignores other keys' );

console.log( `${checks - failures} of ${checks} checks passed.` );
process.exit( failures > 0 ? 1 : 0 );
