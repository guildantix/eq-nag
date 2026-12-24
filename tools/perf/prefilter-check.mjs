// Checks the trigger prefilter (src/electron/utilities/trigger-prefilter.js):
// a phrase that matches a log line must always be a candidate for it.
//
//   node tools/perf/prefilter-check.mjs
//       Unit cases, a small synthetic library and log, and a replay that compiles
//       generated phrases (several character names, leading-caret phrases, the
//       predefined triggers) the way the app does and checks that every phrase
//       that matches a line was a candidate for it.
//
//   node tools/perf/prefilter-check.mjs --triggers <trigger-database.json copy> --log <log copy>
//       [--name <character>]
//       Also runs every phrase of a real library on every line of a real log.
//       Use copies; only counts are printed, never phrases or log lines.

import { createRequire } from 'module';
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire( import.meta.url );
const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const StringUtilities = require( path.join( root, 'src/electron/utilities/string.js' ) );
const Prefilter = require( path.join( root, 'src/electron/utilities/trigger-prefilter.js' ) );

const characterName = 'Soandso';
const timestampRegex = /^\[(.*?)\]\s*/i;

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

// ---- Unit cases: literal extraction ----

const regexCases = [
    [ 'caret and plain text', '^Soandso begins to cast', [ 'soandso begins to cast' ] ],
    [ 'alternation', 'ooze|slime', [ 'ooze', 'slime' ] ],
    [ 'alternation with a short branch', 'ab|cdef', null ],
    [ 'empty branch', 'abcd|', null ],
    [ 'optional char', 'colou?rs here', [ 'rs here' ] ],
    [ 'optional char first', 'a?bcd', [ 'bcd' ] ],
    [ 'star char', 'abcd*efgh', [ 'efgh' ] ],
    [ 'plus char', 'abc+d', [ 'abc' ] ],
    [ 'lazy quantifier', 'abcd+?xy', [ 'abcd' ] ],
    [ 'zero-or-more braces', 'abc{0,2}', null ],
    [ 'zero braces', 'abcd{0}', [ 'abc' ] ],
    [ 'optional group', 'ab(c)?defg', [ 'defg' ] ],
    [ 'escaped punctuation', 'Hit\\.\\d+ now', [ 'hit.' ] ],
    [ 'escaped pipe', 'a\\|bcd', [ 'a|bcd' ] ],
    [ 'escape classes break runs', 'foo\\sbar\\bbaz!', [ 'baz!' ] ],
    [ 'character class', '[Gg]rats everyone', [ 'rats everyone' ] ],
    [ 'class with bracket and pipe', '[\\]|]abcd', [ 'abcd' ] ],
    [ 'group is skipped', '(foo|bar) baz qux', [ ' baz qux' ] ],
    [ 'nested group', '((a|b)c)defg', [ 'defg' ] ],
    [ 'lookahead is skipped', 'foo(?=bar)baz', [ 'foo' ] ],
    [ 'named group', '(?<who>\\w+) hits you', [ ' hits you' ] ],
    [ 'S shortcode', '{S} tells you, \'', [ ' tells you, \'' ] ],
    [ 'S shortcode with number', '{S1}foo{S2}', [ 'foo' ] ],
    [ 'C shortcode is skipped before the name is filled in', '{C} is here', [ ' is here' ] ],
    [ 'N shortcode', '{N1}/{N2} points', [ ' points' ] ],
    [ 'N conditional', 'You hit for {N>5} damage', [ 'you hit for ' ] ],
    [ 'N range conditional', '{N(1,5)} stacks', [ ' stacks' ] ],
    [ 'TS shortcode', 'Left {TS} remaining', [ ' remaining' ] ],
    [ 'L shortcode', '{L1} joined', [ ' joined' ] ],
    [ 'variable', 'Your ${SpellBeingCast} spell', [ ' spell' ] ],
    [ 'unclosed brace is literal', 'foo{bar', [ 'foo' ] ],
    [ 'non-ASCII breaks runs', 'café open', [ ' open' ] ],
    [ 'non-ASCII leaves too little', 'naïve', null ],
    [ 'case is lowered', 'Ooze Mound', [ 'ooze mound' ] ],
    [ 'not truncated at 26', 'abcdefghijklmnopqrstuvwxyz', [ 'abcdefghijklmnopqrstuvwxyz' ] ],
    [ 'truncated to 32', 'abcdefghijklmnopqrstuvwxyzabcdefghijklmn', [ 'abcdefghijklmnopqrstuvwxyzabcdef' ] ],
    [ 'exactly 32 is kept', 'abcdefghijklmnopqrstuvwxyzabcdef', [ 'abcdefghijklmnopqrstuvwxyzabcdef' ] ],
    [ 'longest wins', 'ab.cdef.ghi', [ 'cdef' ] ],
    [ 'numeric quantifier keeps the char', 'abc{2}de', [ 'abc' ] ],
    [ 'numeric range quantifier', 'abc{0,3}defg', [ 'defg' ] ],
    [ 'too short', 'ab', null ],
    [ 'empty', '', null ],
    [ 'unclosed group', '(unclosed', null ],
    [ 'unmatched close', 'foo)', null ],
    [ 'unclosed class', '[abc', null ],
    [ 'nothing to repeat', '*bad', null ],
    [ 'double quantifier', 'a**b', null ],
    [ 'trailing backslash', 'abc\\', null ],
    [ 'named backreference', '^(?<who>\\w+) heals \\k<who> for', null ],
    [ 'named backreference arguments are not literal', '(?<who>x)\\k<who>', null ],
    [ 'hex escape', 'abc\\x27def', null ],
    [ 'hex escape arguments are not literal', 'ab\\x27cd', null ],
    [ 'unicode escape', 'abc\\u0041de', null ],
    [ 'unicode escape arguments are not literal', 'ab\\u0041cd', null ],
    [ 'unicode brace escape', 'ab\\u{41}defg', null ],
    [ 'control escape', 'abc\\cJde', null ],
    [ 'control escape argument is not literal', 'ab\\cJ', null ],
    [ 'property escape', 'ab\\p{L}cdef', null ],
    [ 'negated property escape', 'ab\\P{Lu}cdef', null ],
    [ 'numeric backreference', 'ab\\1cdef', null ],
    [ 'multi digit backreference', 'ab\\12cdef', null ],
    [ 'octal escape', 'ab\\0cdef', null ],
    [ 'incomplete hex escape', 'abc\\x', null ],
    [ 'unclosed property escape', 'abc\\p{L', null ],
    [ 'hex escape without digits before a pipe', 'foo\\x|barbaz|quxquux', null ],
    [ 'unicode escape without digits before a pipe', 'foo\\u|barbaz|quxquux', null ],
    [ 'control escape without a letter before a pipe', 'foo\\c|barbaz|quxquux', null ],
    [ 'hex escape with one digit before a pipe', 'foo\\x4|barbaz|quxquux', null ],
    [ 'hex escape before a class', 'abc\\x[|bcdef]', null ],
    [ 'hex escape before another escape', '\\x\\x41A', null ],
    [ 'control escape before a pipe', 'abc\\c|bcdef|xxxxxxx', null ],
    [ 'argument free escapes still end a run', 'abc\\nde\\tfghi\\vjkl', [ 'fghi' ] ],
    [ 'unknown letter escape', 'abc\\zdef', null ],
    [ 'brace group with alternation', 'abc{foo|bar}def', null ],
    [ 'brace group that is not a shortcode', 'abc{ foo }def', null ],
    [ 'brace group without digits before the comma', 'abcd{,3}', null ],
    [ 'quantifier keeps one required char', 'abcd{2,3}ef', [ 'abcd' ] ],
    [ 'zero lower bound drops the char', 'ab{0,3}cdef', [ 'cdef' ] ],
    [ 'open ended zero bound drops the char', 'ab{0,}cdef', [ 'cdef' ] ],
];

regexCases.forEach( ( [ label, source, expected ] ) => {
    const result = Prefilter.extractRegexLiterals( source );
    check( same( result, expected ), `regex literals: ${label}` );
} );

// ---- Unit cases: the character name is filled in before the literals are read ----

const nameCases = [
    [ 'C shortcode', '{C} is here', characterName, [ 'soandso is here' ] ],
    [ 'character variable', '${Character} is here', characterName, [ 'soandso is here' ] ],
    [ 'lower case code', '{c} is here', characterName, [ 'soandso is here' ] ],
    [ 'mixed case variable', '${CHARACTER} is here', characterName, [ 'soandso is here' ] ],
    [ 'another name', '{C} is here', 'Xyzzy', [ 'xyzzy is here' ] ],
    [ 'alternation with a name', '{C}|Foo bar', characterName, [ 'soandso', 'foo bar' ] ],
    [ 'name alone', '^{C}', characterName, [ 'soandso' ] ],
    [ 'name too short to filter', '^{C}', 'Ab', null ],
    [ 'quantifier applies to the last letter', 'Hello {C}?', characterName, [ 'hello soands' ] ],
    [ 'counted quantifier applies to the last letter', 'x{C}{2}y', characterName, [ 'xsoandso' ] ],
    [ 'name inside a class', '[{C}]abc', characterName, [ 'abc' ] ],
    [ 'name inside a group', '({C}|Bob) hits', characterName, [ ' hits' ] ],
    [ 'name inside a lookahead', 'abc(?={C})', characterName, [ 'abc' ] ],
    [ 'no name given is substituted as the text null', '{C} is here', null, [ 'null is here' ] ],
    [ 'empty name', '{C} is here', '', [ ' is here' ] ],
    [ 'dollar ampersand in the name puts the code back in', '{C} is here', 'So$&so', [ 'so is here' ] ],
    [ 'dot in the name ends the literal', '{C} is here', 'A.b', [ 'b is here' ] ],
    [ 'unclosed group in the name', '{C} is here', 'A(b', null ],
    [ 'pipe in the name splits the phrase', '{C} is here', 'Zed|Yed', [ 'zed', 'yed is here' ] ],
    [ 'name before more shortcodes', '{C} hits {S} for {N} damage', characterName, [ 'soandso hits ' ] ],
    [ 'forty character literal after the name', '{C} abcdefghijklmnopqrstuvwxyzabcdefghijklmn', characterName, [ 'soandso abcdefghijklmnopqrstuvwx' ] ],
];

nameCases.forEach( ( [ label, source, name, expected ] ) => {
    const result = Prefilter.extractRegexLiterals( StringUtilities.fillCharacterName( source, name ) );
    check( same( result, expected ), `name fill-in: ${label} (got ${JSON.stringify( result )})` );
} );

// The compiler fills the name through the same helper, so both read the same text.
[ characterName, 'Xyzzy', 'A.b', 'So$&so' ].forEach( name => {
    const source = '^{C} sees ${Character} and {c}';
    const compiled = StringUtilities.parseShortCodesToRegex( source, name );
    check( compiled === StringUtilities.fillCharacterName( source, name ), `fill-in matches the compiler for ${name}` );
} );

// ---- Unit cases: anchored literals ----

const entryCases = [
    [ 'anchored run', '^You begin casting', [ { literal: 'you begin casting', anchored: true } ] ],
    [ 'no caret', 'You begin casting', [ { literal: 'you begin casting', anchored: false } ] ],
    [ 'anchored filled name', '^Soandso is hit with a silk', [ { literal: 'soandso is hit with a silk', anchored: true } ] ],
    [ 'anchored literal is cut to 32', '^abcdefghijklmnopqrstuvwxyzabcdefghijklmn', [ { literal: 'abcdefghijklmnopqrstuvwxyzabcdef', anchored: true } ] ],
    [ 'only the first branch is anchored', '^abcd|efgh', [ { literal: 'abcd', anchored: true }, { literal: 'efgh', anchored: false } ] ],
    [ 'both branches anchored', '^abcd|^efgh', [ { literal: 'abcd', anchored: true }, { literal: 'efgh', anchored: true } ] ],
    [ 'second branch only', 'abcd|^efgh', [ { literal: 'abcd', anchored: false }, { literal: 'efgh', anchored: true } ] ],
    [ 'group after the caret', '^(abc|def) ghij', [ { literal: ' ghij', anchored: false } ] ],
    [ 'group holding the caret', '(^abc|def)ghij', [ { literal: 'ghij', anchored: false } ] ],
    [ 'modifier group', '(?m:^abcd) efgh', [ { literal: ' efgh', anchored: false } ] ],
    [ 'lookahead after the caret', '^(?=abcd)abcd efg', [ { literal: 'abcd efg', anchored: false } ] ],
    [ 'escaped caret is a literal', '\\^abcd', [ { literal: '^abcd', anchored: false } ] ],
    [ 'escaped caret after the caret', '^\\^abcd', [ { literal: '^abcd', anchored: true } ] ],
    [ 'optional first character', '^a?bcde', [ { literal: 'bcde', anchored: false } ] ],
    [ 'zero count first character', '^a{0}bcde', [ { literal: 'bcde', anchored: false } ] ],
    [ 'class after the caret', '^[Yy]ou hit', [ { literal: 'ou hit', anchored: false } ] ],
    [ 'dot after the caret', '^.abcd', [ { literal: 'abcd', anchored: false } ] ],
    [ 'shortcode after the caret', '^{S} tells you', [ { literal: ' tells you', anchored: false } ] ],
    [ 'caret in the middle', 'abc^defg', [ { literal: 'defg', anchored: false } ] ],
    [ 'second caret', '^^abcd', [ { literal: 'abcd', anchored: false } ] ],
    [ 'quantified caret', '^+abcd', [ { literal: 'abcd', anchored: false } ] ],
    [ 'plus keeps the first run anchored', '^abc+defg', [ { literal: 'abc', anchored: true } ] ],
    [ 'long unanchored run beats a short anchored one', '^you .*the quick brown fox', [ { literal: 'the quick brown fox', anchored: false } ] ],
    [ 'anchored run of eight beats a longer run', '^you hit .*the quick brown fox jumps', [ { literal: 'you hit ', anchored: true } ] ],
    [ 'anchored run half as long wins', '^abcdef.*abcdefghijkl', [ { literal: 'abcdef', anchored: true } ] ],
    [ 'anchored tie wins', '^abcdef.*ghijkl', [ { literal: 'abcdef', anchored: true } ] ],
    [ 'anchored run too short', '^ab.*cdefghij', [ { literal: 'cdefghij', anchored: false } ] ],
    [ 'caret alone', '^', null ],
    [ 'leading space is a literal', '^ abc', [ { literal: ' abc', anchored: true } ] ],
];

entryCases.forEach( ( [ label, source, expected ] ) => {
    const result = Prefilter.extractRegexEntries( source );
    check( same( result, expected ), `regex entries: ${label} (got ${JSON.stringify( result )})` );
} );

const plainCases = [
    [ 'plain text', 'Hello World', 'hello world' ],
    [ 'short phrase', 'ab', 'ab' ],
    [ 'truncated', 'abcdefghijklmnopqrstuvwxyzabcdefghijklmn', 'abcdefghijklmnopqrstuvwxyzabcdef' ],
    [ 'character code stays in the text', '{C} waves', '{c} waves' ],
    [ 'character variable is always run', '${Character} waves', null ],
    [ 'non-ASCII', 'Café', 'café' ],
    [ 'variable', 'Your ${SpellBeingCast} spell', null ],
    [ 'empty', '', null ],
];

plainCases.forEach( ( [ label, phrase, expected ] ) => {
    check( Prefilter.extractPlainLiteral( phrase ) === expected, `plain literal: ${label}` );
} );

// ---- Unit cases: automaton against a plain search ----

{
    const literals = [ 'he', 'she', 'his', 'hers', 'soandso hit', 'soandso', 'abcabcabc', 'bca', 'éa' ];
    const automaton = Prefilter.build( literals.map( ( literal, key ) => ( { literal, key } ) ) );
    const marks = new Int32Array( literals.length );
    let seed = 12345;
    const random = () => ( seed = ( seed * 1103515245 + 12345 ) & 0x7fffffff ) / 0x7fffffff;
    const alphabet = 'hesisoandabc é';
    let stamp = 0;
    let mismatches = 0;

    for ( let n = 0; n < 5000; n++ ) {
        let line = '';
        const length = Math.floor( random() * 40 );
        for ( let i = 0; i < length; i++ ) {
            line += alphabet[ Math.floor( random() * alphabet.length ) ];
        }
        stamp++;
        automaton.candidates( line, marks, stamp );
        literals.forEach( ( literal, key ) => {
            if ( ( marks[ key ] === stamp ) !== line.includes( literal ) ) {
                mismatches++;
            }
        } );
    }
    check( mismatches === 0, `automaton agrees with includes (${mismatches} mismatches)` );

    const empty = Prefilter.build( [] );
    empty.candidates( 'anything', marks, 99 );
    check( true, 'empty automaton runs' );
}

// ---- Unit cases: anchored literals against startsWith ----

{
    const entries = [
        { literal: 'soandso', key: 0, anchored: true },
        { literal: 'soandso hit', key: 1, anchored: true },
        { literal: 'you', key: 2, anchored: true },
        { literal: 'hit', key: 3 },
        { literal: 'soandso', key: 4 },
        { literal: 'abcdefghijklmnopqrstuvwxyzabcdef', key: 5, anchored: true },
    ];
    const automaton = Prefilter.build( entries );
    const marks = new Int32Array( entries.length );
    const alphabet = [ 'soandso', ' hit', 'you', 'hit', ' ', 'x', 'abcdefghijklmnopqrstuvwxyzabcdef', 'abcdefghijklmnopqrstuvwxyzabcdefg' ];
    let seed = 777;
    const random = () => ( seed = ( seed * 1103515245 + 12345 ) & 0x7fffffff ) / 0x7fffffff;
    let stamp = 0;
    let mismatches = 0;

    for ( let n = 0; n < 5000; n++ ) {
        let line = '';
        const pieces = Math.floor( random() * 5 );
        for ( let i = 0; i < pieces; i++ ) {
            line += alphabet[ Math.floor( random() * alphabet.length ) ];
        }
        stamp++;
        automaton.candidates( line, marks, stamp );
        entries.forEach( ( entry, key ) => {
            const expected = entry.anchored ? line.startsWith( entry.literal ) : line.includes( entry.literal );
            if ( ( marks[ key ] === stamp ) !== expected ) {
                mismatches++;
            }
        } );
    }
    check( mismatches === 0, `anchored automaton agrees with startsWith and includes (${mismatches} mismatches)` );
    check( automaton.anchoredNodeCount > 1, 'anchored literals are kept in the prefix trie' );
    check( Prefilter.build( [ { literal: 'abc', key: 0 } ] ).anchoredNodeCount === 0, 'no prefix trie without anchored literals' );
}

// ---- Compiling phrases the way the app does ----

/**
 * Expands the Nag shortcodes of a regex phrase into plain regex source, so the
 * check matches lines with the same regex the app compiles.
 *
 * @param {string} source The phrase, as the user wrote it.
 * @param {string} name The character name.
 * @returns {string}
 */
function expandShortcodes( source, name ) {
    let value = source;
    value = StringUtilities.parseNConditionalCodesToRegex( value, name )?.value ?? value;
    value = StringUtilities.parseShortCodesToRegex( value, name );
    value = StringUtilities.parseStoredVariablesToRegexConditional( value, false ).value;
    value = StringUtilities.parseListCodesToRegexConditionals( value ).value;
    value = StringUtilities.parseSequentialGroupsToRegexConditionals( value, false ).value;
    return value;
}










/**
 * Returns a function that tells whether the phrase matches a (not lowered)
 * line, or null if it can't be compiled.
 *
 * @param {{phrase: string, useRegEx?: boolean, ignoreCase?: boolean}} phrase The phrase.
 * @param {string} name The character name.
 * @returns {((line: string) => boolean)|null}
 */
function compilePhrase( phrase, name ) {
    if ( !phrase.phrase || typeof phrase.phrase !== 'string' ) {
        return null;
    }

    if ( !phrase.useRegEx ) {
        if ( phrase.phrase.includes( '${' ) ) {
            return null;
        }
        const lower = phrase.phrase.toLowerCase();
        return line => line.toLowerCase().indexOf( lower ) > -1;
    }

    try {
        const regex = new RegExp( expandShortcodes( phrase.phrase, name ), phrase.ignoreCase ? 'i' : undefined );
        return line => regex.exec( line ) !== null;
    } catch {
        return null;
    }
}










/**
 * Runs every phrase on every line and checks that each match was a candidate.
 * Returns counts only, so a real library or log is never echoed.
 *
 * @param {{phrase: string, useRegEx?: boolean, ignoreCase?: boolean}[]} phrases The phrases.
 * @param {string[]} lines The log lines, without timestamps.
 * @param {string} name The character name; it is filled in the way the app does.
 * @returns {Record<string, number>}
 */
function runLibrary( phrases, lines, name = characterName ) {
    const entries = [];
    const matchers = [];
    let withLiteral = 0;
    let alwaysRun = 0;
    let uncompilable = 0;

    phrases.forEach( ( phrase, key ) => {
        const matcher = compilePhrase( phrase, name );
        matchers.push( matcher );
        if ( !matcher ) {
            uncompilable++;
            return;
        }

        let found = null;
        if ( phrase.useRegEx ) {
            found = Prefilter.extractRegexEntries( StringUtilities.fillCharacterName( phrase.phrase, name ) );
        } else if ( !/{L([0-9]*?)}/i.test( phrase.phrase ) ) {
            const literal = Prefilter.extractPlainLiteral( phrase.phrase );
            found = literal ? [ { literal, anchored: false } ] : null;
        }

        if ( found ) {
            withLiteral++;
            found.forEach( entry => entries.push( { literal: entry.literal, anchored: entry.anchored, key } ) );
        } else {
            alwaysRun++;
        }
    } );

    const automaton = Prefilter.build( entries );
    const marks = new Int32Array( phrases.length );
    const hasLiteral = new Set( entries.map( e => e.key ) );
    const anchoredLiteralsByKey = new Map();
    entries.filter( entry => entry.anchored ).forEach( entry => {
        anchoredLiteralsByKey.set( entry.key, [ ...( anchoredLiteralsByKey.get( entry.key ) ?? [] ), entry.literal ] );
    } );
    let stamp = 0;
    let candidates = 0;
    let matches = 0;
    let misses = 0;
    let anchorDrops = 0;

    lines.forEach( line => {
        stamp++;
        const lowerLine = line.toLowerCase();
        automaton.candidates( lowerLine, marks, stamp );

        for ( let key = 0; key < phrases.length; key++ ) {
            if ( hasLiteral.has( key ) && marks[ key ] === stamp ) {
                candidates++;
            } else if ( anchoredLiteralsByKey.get( key )?.some( literal => lowerLine.includes( literal ) ) ) {
                // Only the anchor kept it out: the literal is in the line, not at its start.
                anchorDrops++;
            }

            if ( matchers[ key ] && matchers[ key ]( line ) ) {
                matches++;
                if ( hasLiteral.has( key ) && marks[ key ] !== stamp ) {
                    misses++;
                }
            }
        }
    } );

    return {
        lines: lines.length,
        phrases: phrases.length,
        withLiteral,
        alwaysRun,
        uncompilable,
        candidates,
        matches,
        misses,
        anchorDrops,
        nodes: automaton.nodeCount,
        anchoredNodes: automaton.anchoredNodeCount,
    };
}










/**
 * Prints the counts of one run.
 *
 * @param {string} title The name of the run.
 * @param {Record<string, number>} result The counts from runLibrary.
 */
function report( title, result ) {
    const possible = result.lines * result.withLiteral;
    const rate = possible > 0 ? ( 100 * result.candidates / possible ).toFixed( 2 ) : '0';
    console.log( `${title}: ${result.lines} lines, ${result.phrases} phrases, ${result.withLiteral} with a literal ` +
        `(${( 100 * result.withLiteral / Math.max( 1, result.phrases ) ).toFixed( 1 )}%), ${result.alwaysRun} always run, ` +
        `${result.uncompilable} not compiled, ${result.matches} matches, candidate rate ${rate}%, ${result.misses} misses, ${result.anchorDrops} dropped by an anchor, ` +
        `${result.nodes} automaton nodes, ${result.anchoredNodes} prefix trie nodes` );
}

// ---- Synthetic library and log ----

const syntheticPhrases = [
    { phrase: 'You have been slain by', useRegEx: false },
    { phrase: 'Soandso tells the guild', useRegEx: false },
    { phrase: 'ooze', useRegEx: false },
    { phrase: '^{S} tells you, \'(?<msg>.+)\'$', useRegEx: true },
    { phrase: '^(?<name>\\w+) hits (YOU|you) for {N>5} points of damage\\.', useRegEx: true },
    { phrase: 'You begin casting (?<spell>.+?)\\.$', useRegEx: true, ignoreCase: true },
    { phrase: '^Your (?<spell>.+?) spell has worn off( of (?<target>.+?))?\\.$', useRegEx: true },
    { phrase: 'Mez|mesmerize|enthrall', useRegEx: true },
    { phrase: '^{C} (feels|looks) better', useRegEx: true },
    { phrase: 'colou?r of the (north|south) wind', useRegEx: true },
    { phrase: 'Timer: {TS}', useRegEx: true },
    { phrase: '(.+) is no longer stunned', useRegEx: true },
    { phrase: 'Soandso is on cooldown {N1}/{N2}', useRegEx: true, ignoreCase: true },
    { phrase: '[Ww]elcome to (the )?Crystal Caverns', useRegEx: true },
    { phrase: 'a\\.b\\+c', useRegEx: true },
    { phrase: 'finé wine', useRegEx: true },
    { phrase: 'Dragon', useRegEx: false },
    { phrase: '(unclosed', useRegEx: true },
    { phrase: '', useRegEx: false },
    { phrase: 'ab', useRegEx: true },
    { phrase: 'Your ${SpellBeingCast} spell is interrupted.', useRegEx: false },
];

const syntheticLines = [
    'Soandso tells the guild, \'hello there\'',
    'Otherguy tells you, \'hi\'',
    'You have been slain by a gooey ooze!',
    'A gooey ooze hits YOU for 12 points of damage.',
    'A gooey ooze hits you for 3 points of damage.',
    'You begin casting Soothing Light.',
    'YOU BEGIN CASTING SOOTHING LIGHT.',
    'Your Soothing Light spell has worn off of Friendo.',
    'Your Soothing Light spell has worn off.',
    'The mez breaks and you MEZ again, to mesmerize and Enthrall.',
    'Soandso feels better',
    'Soandso looks better',
    'The colour of the north wind and the color of the south wind',
    'Timer: 5 minutes',
    'Gobbo is no longer stunned',
    'SOANDSO IS ON COOLDOWN 3/4',
    'Welcome to Crystal Caverns',
    'welcome to the Crystal Caverns',
    'xa.b+cx',
    'A finé wine was served',
    'A Dragon appears!',
    'Nothing relevant happens here.',
    'ab',
    '',
];

report( 'synthetic', ( () => {
    const result = runLibrary( syntheticPhrases, syntheticLines );
    check( result.misses === 0, `synthetic library: ${result.misses} misses` );
    check( result.matches > 20, `synthetic library: ${result.matches} matches seen` );
    check( result.candidates < result.lines * result.withLiteral, 'synthetic library: filters out some lines' );
    return result;
} )() );

// ---- Fuzz: random regex phrases against lines they match ----

/**
 * Builds random regex phrases together with a line each one matches, and
 * reports any whose literals are missing from a matching line (a prefilter
 * miss).  The seed makes a failure repeatable.
 *
 * @param {number} seed The random seed.
 * @param {number} patternCount How many phrases to generate.
 * @param {string} name The character name that {C} stands for.
 * @param {{patternLimit: number, phrases: object[], lines: string[]}|null} collection Receives the
 *     phrases and lines of the first patterns, for a replay over a whole library.
 * @returns {object} The counts, and any false negatives found.
 */
function fuzzExtractor( seed, patternCount, name, collection = null ) {
    let state = seed >>> 0;
    const random = () => {
        state = ( state + 0x6D2B79F5 ) >>> 0;
        let t = state;
        t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
        t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
        return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;
    };
    const int = ( min, max ) => min + Math.floor( random() * ( max - min + 1 ) );
    const pick = list => list[ Math.floor( random() * list.length ) ];
    const chance = p => random() < p;

    const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGH';
    const punctuation = ' ,\'-:;!@#%&=<>/"_~';
    const nonAscii = [ 'é', 'ñ', 'ß', 'Σ', 'İ', '日' ];
    const metaCharacters = '.+*?^$()[]{}|\\';
    const escapeLiteral = c => ( metaCharacters.includes( c ) ? '\\' + c : c );

    const literalChar = () => {
        const r = random();
        return r < 0.7 ? pick( letters ) : r < 0.85 ? pick( punctuation ) : r < 0.93 ? pick( nonAscii ) : pick( metaCharacters );
    };

    // Each node is { source, make } where make() returns a string the source matches.
    const literalRun = () => {
        const text = Array.from( { length: int( 3, 9 ) }, () => literalChar() ).join( '' );
        return { source: Array.from( text ).map( escapeLiteral ).join( '' ), make: () => text };
    };

    const singleChar = () => {
        const c = literalChar();
        return { source: escapeLiteral( c ), make: () => c };
    };

    const escapes = [
        [ '\\d', () => String( int( 0, 9 ) ) ],
        [ '\\w', () => pick( [ 'x', 'Q', '7', '_' ] ) ],
        [ '\\s', () => ' ' ],
        [ '\\b', () => '' ],
        [ '\\.', () => '.' ],
        [ '\\D', () => 'k' ],
        [ '\\W', () => '-' ],
        [ '\\S', () => 'z' ],
        // Incomplete escapes: without the u flag they stand for plain characters.
        [ '\\x', () => 'x' ],
        [ '\\x4', () => 'x4' ],
        [ '\\u', () => 'u' ],
        [ '\\u12', () => 'u12' ],
        [ '\\c', () => '\\c' ],
        [ '\\c1', () => '\\c1' ],
        [ '\\x27', () => '\'' ],
        [ '\\u0041', () => 'A' ],
        [ '\\u{41}', () => 'u'.repeat( 41 ) ],
        [ '\\cJ', () => '\n' ],
        [ '\\p{L}', () => 'p{L}' ],
        [ '\\0', () => '\0' ],
    ];
    const escapeNode = () => {
        const [ source, make ] = pick( escapes );
        return { source, make };
    };

    const classes = [
        [ '[abc]', () => pick( [ 'a', 'b', 'c' ] ) ],
        [ '[a-f]', () => pick( [ 'a', 'c', 'f' ] ) ],
        [ '[Gg]', () => pick( [ 'G', 'g' ] ) ],
        [ '[^x]', () => 'q' ],
        [ '[\\d.]', () => pick( [ '4', '.' ] ) ],
        [ '[|\\]]', () => pick( [ '|', ']' ] ) ],
        [ '[\\w ]', () => pick( [ 'w', ' ' ] ) ],
    ];
    const classNode = () => {
        const [ source, make ] = pick( classes );
        return { source, make };
    };

    const shortcodes = [
        [ '{S}', () => pick( [ 'Bob', 'Soandso', 'a b' ] ) ],
        [ '{S1}', () => 'Gob' ],
        [ '{N}', () => String( int( 0, 99 ) ) ],
        [ '{N1}', () => String( int( 0, 99 ) ) ],
        [ '{C}', () => name ],
        [ '${Character}', () => name ],
        [ '{TS}', () => pick( [ '12:30', '5', '1:02:03' ] ) ],
        [ '{L}', () => 'item' ],
        [ '{L1}', () => 'item' ],
        [ '{N>5}', () => String( int( 6, 99 ) ) ],
        [ '{N<5}', () => String( int( 0, 4 ) ) ],
        [ '{N(1,5)}', () => String( int( 1, 5 ) ) ],
    ];
    const shortcodeNode = () => {
        const [ source, make ] = pick( shortcodes );
        return { source, make };
    };

    const quantifiers = [
        [ '?', () => int( 0, 1 ) ],
        [ '*', () => int( 0, 2 ) ],
        [ '+', () => int( 1, 3 ) ],
        [ '{2}', () => 2 ],
        [ '{0,2}', () => int( 0, 2 ) ],
        [ '{1,3}', () => int( 1, 3 ) ],
        [ '{0}', () => 0 ],
        [ '{0,}', () => int( 0, 2 ) ],
        [ '{2,}', () => int( 2, 3 ) ],
    ];
    // Groups only get bounded quantifiers, so nested repeats can't backtrack catastrophically.
    const boundedQuantifiers = quantifiers.filter( q => !'*+'.includes( q[ 0 ] ) && !q[ 0 ].endsWith( ',}' ) );
    const quantify = ( node, bounded ) => {
        const [ suffix, count ] = pick( bounded ? boundedQuantifiers : quantifiers );
        const lazy = chance( 0.2 ) ? '?' : '';
        return { source: node.source + suffix + lazy, make: () => Array.from( { length: count() }, () => node.make() ).join( '' ) };
    };

    // A named group followed by a reference to it.  Names are unique per phrase.
    let referenceCount = 0;
    const backreferencePair = () => {
        const name = 'ref' + ( referenceCount++ );
        const word = Array.from( { length: int( 1, 4 ) }, () => pick( letters ) ).join( '' );
        const separator = Array.from( { length: int( 2, 6 ) }, () => pick( letters + ' ' ) ).join( '' );
        return {
            source: '(?<' + name + '>' + word + ')' + escapeLiteral( separator ) + '\\k<' + name + '>',
            make: () => word + separator + word,
        };
    };

    const alternation = ( depth, allowEmptyBranch ) => {
        const branches = Array.from( { length: int( 1, 3 ) }, () => sequence( depth, allowEmptyBranch ) );
        return { source: branches.map( b => b.source ).join( '|' ), make: () => pick( branches ).make() };
    };

    const group = depth => {
        const inner = alternation( depth + 1, true );
        const r = random();
        const open = r < 0.3 ? '(' : r < 0.5 ? '(?:' : r < 0.68 ? '(?<name' + int( 1, 99 ) + '>' : r < 0.8 ? '(?=' : r < 0.9 ? '(?m:' : '(?i:';
        // A caret inside a group is not a line start for the phrase as a whole.
        const innerCaret = chance( 0.15 ) ? '^' : '';
        return { source: open + innerCaret + inner.source + ')', make: () => ( open === '(?=' ? '' : inner.make() ) };
    };

    const atom = depth => {
        const r = random();
        if ( r < 0.42 ) {
            return literalRun();
        }
        if ( r < 0.50 ) {
            return chance( 0.6 ) ? quantify( singleChar() ) : singleChar();
        }
        if ( r < 0.60 ) {
            return chance( 0.4 ) ? quantify( escapeNode() ) : escapeNode();
        }
        if ( r < 0.68 ) {
            return chance( 0.4 ) ? quantify( classNode() ) : classNode();
        }
        if ( r < 0.78 ) {
            return shortcodeNode();
        }
        if ( r < 0.82 ) {
            return backreferencePair();
        }
        if ( depth < 2 ) {
            const g = group( depth );
            return chance( 0.4 ) ? quantify( g, true ) : g;
        }
        return literalRun();
    };

    const sequence = ( depth, allowEmpty ) => {
        const parts = [];
        const length = allowEmpty && chance( 0.1 ) ? 0 : int( 1, 5 );
        for ( let i = 0; i < length; i++ ) {
            parts.push( atom( depth ) );
        }
        return { source: parts.map( p => p.source ).join( '' ), make: () => parts.map( p => p.make() ).join( '' ) };
    };

    // Anchors go on every top-level branch; the generated instance is the same.
    const pattern = () => {
        if ( chance( 0.06 ) ) {
            // Without the u flag a brace group is plain text, so the pipe inside it
            // splits the whole phrase: the two sides are "before{foo" and "bar}after".
            const before = literalRun();
            const after = literalRun();
            return {
                source: before.source + '{foo|bar}' + after.source,
                make: () => ( chance( 0.5 ) ? before.make() + '{foo' : 'bar}' + after.make() ),
            };
        }

        const branches = Array.from( { length: int( 1, 3 ) }, () => sequence( 0, true ) );
        const startChance = pick( [ 0, 0.3, 1 ] );
        const end = chance( 0.2 ) ? '$' : '';
        return {
            source: branches.map( b => ( chance( startChance ) ? '^' : '' ) + b.source + end ).join( '|' ),
            make: () => pick( branches ).make(),
        };
    };

    const randomText = () => Array.from( { length: int( 0, 6 ) }, () => pick( letters + punctuation ) ).join( '' );

    let patterns = 0;
    let compiled = 0;
    let filtered = 0;
    let lines = 0;
    let matched = 0;
    let anchored = 0;
    const falseNegatives = [];

    for ( let n = 0; n < patternCount; n++ ) {
        patterns++;
        const { source, make } = pattern();
        // The same text the app reads: the name is filled in before the literals are taken.
        const entries = Prefilter.extractRegexEntries( StringUtilities.fillCharacterName( source, name ) );
        if ( entries ) {
            filtered++;
        }
        if ( entries?.some( entry => entry.anchored ) ) {
            anchored++;
        }
        const isCollected = collection !== null && n < collection.patternLimit;

        [ true, false ].forEach( ignoreCase => {
            const matcher = compilePhrase( { phrase: source, useRegEx: true, ignoreCase }, name );
            if ( !matcher ) {
                return;
            }
            compiled++;
            if ( isCollected ) {
                collection.phrases.push( { phrase: source, useRegEx: true, ignoreCase } );
            }

            for ( let k = 0; k < 8; k++ ) {
                let line = make();
                if ( ignoreCase && chance( 0.5 ) ) {
                    line = Array.from( line ).map( c => ( chance( 0.5 ) ? c.toUpperCase() : c.toLowerCase() ) ).join( '' );
                }
                // The line as it is, one character later, mid-line, and with text around it.
                const variants = [ line, ' ' + line, 'x' + line, 'zzz ' + line, line + ' tail', randomText() + line + randomText() ];

                variants.forEach( variant => {
                    lines++;
                    if ( isCollected ) {
                        collection.lines.push( variant );
                    }
                    if ( !matcher( variant ) ) {
                        return;
                    }
                    matched++;

                    const lower = variant.toLowerCase();
                    const isCandidate = entries === null ||
                        entries.some( entry => ( entry.anchored ? lower.startsWith( entry.literal ) : lower.includes( entry.literal ) ) );
                    if ( !isCandidate ) {
                        falseNegatives.push( { source, ignoreCase, line: variant, literals: entries } );
                    }
                } );
            }
        } );
    }

    return { patterns, compiled, filtered, anchored, lines, matched, falseNegatives };
}

// Made-up names, including ones that sit next to regex metacharacters once filled in.
const fuzzNames = [ characterName, 'Xyzzy', 'Bob', 'A.b', 'Q+x', 'So$&so', 'Zed|Yed', 'Mo[', '' ];

fuzzNames.forEach( ( name, nameIndex ) => {
    const result = fuzzExtractor( 20240607 + nameIndex, 3000, name );
    console.log( `fuzz (name ${JSON.stringify( name )}): ${result.patterns} patterns, ${result.compiled} compiled variants, ` +
        `${result.filtered} with literals, ${result.anchored} anchored, ${result.lines} lines, ${result.matched} matched, ` +
        `${result.falseNegatives.length} false negatives` );
    check( result.matched > 1000, `fuzz (name ${JSON.stringify( name )}): only ${result.matched} matching lines generated` );
    check( result.anchored > 100, `fuzz (name ${JSON.stringify( name )}): only ${result.anchored} anchored phrases generated` );
    check( result.falseNegatives.length === 0, `fuzz (name ${JSON.stringify( name )}): ${result.falseNegatives.length} false negatives` );
    // The patterns are synthetic, so printing them is safe.
    result.falseNegatives.slice( 0, 10 ).forEach( c => console.log( `  false negative: /${c.source}/${c.ignoreCase ? 'i' : ''} line ${JSON.stringify( c.line )} literals ${JSON.stringify( c.literals )}` ) );
} );

// ---- Replay: whole libraries, matching triggers with the prefilter on and off ----

/**
 * Returns the lines a log could hold for one sample: as is, one character
 * later, mid-line, with text after it, in other cases, and behind a timestamp
 * the way the app strips it.
 *
 * @param {string} sample The text of one line.
 * @returns {string[]}
 */
function lineVariants( sample ) {
    const variants = [
        sample, ' ' + sample, 'x' + sample, 'The ' + sample, sample + ' tail',
        sample.toUpperCase(), sample.toLowerCase(), '~ ' + sample,
    ];
    const timestamp = '[Mon Jan 01 10:00:00 2024] ';

    return [ ...variants, ...variants.map( variant => ( timestamp + variant ).replace( timestampRegex, '' ) ) ];
}










// Each entry is a phrase and lines it matches; NAME stands for the character name.
const leadingCaretReplayCases = [
    [ '^NAME is hit with a silk', [ 'NAME is hit with a silk' ] ],
    [ '^{C} is hit with a silk', [ 'NAME is hit with a silk by a thing' ] ],
    [ '^${Character} is hit with a silk', [ 'NAME is hit with a silk' ] ],
    [ '^{C}', [ 'NAME', 'NAME says hi' ] ],
    [ '{C}|Foo bar', [ 'NAME', 'a Foo bar' ] ],
    [ '^{C} x|^{C} y', [ 'NAME x', 'NAME y z' ] ],
    [ '^{C} x|y{C} z', [ 'NAME x', 'ayNAME z' ] ],
    [ '^You begin casting', [ 'You begin casting Light.' ] ],
    [ '^abcd|efgh', [ 'abcd one', 'zz efgh' ] ],
    [ '^abcd|^efgh', [ 'abcd one', 'efgh two' ] ],
    [ 'abcd|^efgh', [ 'zz abcd', 'efgh two' ] ],
    [ '(^abcd|efgh)ijkl', [ 'abcdijkl', 'zz efghijkl' ] ],
    [ '(?m:^abcd) efgh', [ 'abcd efgh', 'zz abcd efgh' ] ],
    [ '(?m)^abcd', [ 'abcd' ] ],
    [ '\\^abcd', [ '^abcd', 'x^abcd' ] ],
    [ '^\\^abcd', [ '^abcd', 'x^abcd' ] ],
    [ '^(?=abcd)abcd efg', [ 'abcd efg' ] ],
    [ '^(abcd|efgh) ijkl', [ 'abcd ijkl', 'efgh ijkl' ] ],
    [ '^a?bcde', [ 'abcde', 'bcde', 'xbcde' ] ],
    [ '^a{0}bcde', [ 'bcde', 'abcde' ] ],
    [ '^{S} tells you', [ 'Bob tells you, hi' ] ],
    [ '^{N} hits', [ '12 hits you' ] ],
    [ '^[Yy]ou hit', [ 'you hit', 'You hit' ] ],
    [ '^.abcd', [ 'xabcd', 'abcd' ] ],
    [ '^a+bcd', [ 'aaabcd', 'abcd' ] ],
    [ '^abc+d', [ 'abccd', 'abcd' ] ],
    [ '^ leading space', [ ' leading space', 'leading space' ] ],
    [ '^abcd$', [ 'abcd', 'abcde' ] ],
    [ '^{C}?abcd', [ 'NAMEabcd', 'abcd', 'NAMabcd' ] ],
    [ '^{C}{2}x', [ 'NAMENAMEx', 'NAMEx' ] ],
    [ '^[{C}]abcd', [ 'Sabcd', 'abcd' ] ],
    [ '^you hit .*the quick brown fox jumps', [ 'you hit it with the quick brown fox jumps' ] ],
    [ '^you .*the quick brown fox', [ 'you see the quick brown fox', 'then you see the quick brown fox' ] ],
    [ '^abcdefghijklmnopqrstuvwxyzabcdefghijklmn', [ 'abcdefghijklmnopqrstuvwxyzabcdefghijklmn' ] ],
    [ 'x{C} abcdefghijklmnopqrstuvwxyzabcdefghijklmn', [ 'xNAME abcdefghijklmnopqrstuvwxyzabcdefghijklmn' ] ],
    [ '^abcd.*\\.{C}\\.', [ 'abcd see .NAME.' ] ],
    [ '\\.{C}\\.|^({C})', [ 'a .NAME.', 'NAME' ] ],
];

fuzzNames.forEach( name => {
    const phrases = [];
    const lines = [];
    leadingCaretReplayCases.forEach( ( [ source, samples ] ) => {
        [ true, false ].forEach( ignoreCase => phrases.push( { phrase: source, useRegEx: true, ignoreCase } ) );
        samples.forEach( sample => lines.push( ...lineVariants( sample.replaceAll( 'NAME', name ) ) ) );
    } );

    const result = runLibrary( phrases, lines, name );
    report( `leading caret replay (name ${JSON.stringify( name )})`, result );
    check( result.misses === 0, `leading caret replay (name ${JSON.stringify( name )}): ${result.misses} misses` );
    check( result.matches > 100, `leading caret replay (name ${JSON.stringify( name )}): ${result.matches} matches seen` );
    // A name too short for a literal, or with a metacharacter, may leave nothing anchored.
    if ( name.length >= 3 && !/[^A-Za-z]/.test( name ) ) {
        check( result.anchorDrops > 0, `leading caret replay (name ${JSON.stringify( name )}): the anchor dropped no candidates` );
    }
} );

// The predefined triggers of the repository, compiled with each name, over made-up sample lines.
{
    const folder = path.join( root, 'src/electron/data/predefined-triggers' );
    const phrases = readdirSync( folder )
        .filter( file => file.endsWith( '.json' ) )
        .flatMap( file => {
            const data = JSON.parse( readFileSync( path.join( folder, file ), 'utf8' ) );
            return ( Array.isArray( data ) ? data : data.triggers ?? [ data ] ).flatMap( trigger => trigger.capturePhrases ?? [] );
        } )
        .filter( phrase => phrase?.phrase?.length > 0 );
    const samples = [
        'You begin casting Soothing Light.', 'You activate Some Epic.', 'You begin singing Some Hymn.',
        'Your Soothing Light spell is interrupted.', 'Bob resisted your Soothing Light', 'Your Soothing Light spell did not take hold.',
        'You have entered Crystal Caverns.', 'LOADING, PLEASE WAIT...', '[Mon Jan 01 10:00:00 2024] NAME says, ZONE: Crystal (Cave) ',
        'NAME clears their mind.', '~ NAME clears their mind.', 'NAME wonders who is pushing.', '~ NAME wonders who is pushing.',
        'Someone requests an update.', 'Someone wonders who is pushing.',
    ];

    fuzzNames.filter( name => name.length > 0 ).forEach( name => {
        const lines = samples.flatMap( sample => lineVariants( sample.replaceAll( 'NAME', name ) ) );
        const result = runLibrary( phrases, lines, name );
        report( `predefined triggers (name ${JSON.stringify( name )})`, result );
        check( result.misses === 0, `predefined triggers (name ${JSON.stringify( name )}): ${result.misses} misses` );
    } );

    const result = runLibrary( phrases, samples.flatMap( sample => lineVariants( sample.replaceAll( 'NAME', characterName ) ) ) );
    check( phrases.length > 0, 'predefined triggers: phrases found' );
    check( result.matches > 10, `predefined triggers: ${result.matches} matches seen` );
}

// The generated phrases of the fuzz, run as one library against all their lines.
fuzzNames.slice( 0, 4 ).forEach( ( name, nameIndex ) => {
    const collection = { patternLimit: 150, phrases: [], lines: [] };
    fuzzExtractor( 777 + nameIndex, 150, name, collection );
    const result = runLibrary( collection.phrases, collection.lines, name );
    report( `fuzz library replay (name ${JSON.stringify( name )})`, result );
    check( result.misses === 0, `fuzz library replay (name ${JSON.stringify( name )}): ${result.misses} misses` );
    check( result.matches > 500, `fuzz library replay (name ${JSON.stringify( name )}): ${result.matches} matches seen` );
} );

// ---- Library mode ----

/**
 * Returns the value after a command line option, or null if it isn't given.
 *
 * @param {string} name The option, such as --log.
 * @returns {string|null}
 */
function argument( name ) {
    const index = process.argv.indexOf( name );
    return index > -1 ? process.argv[ index + 1 ] : null;
}

const triggersFile = argument( '--triggers' );
const libraryName = argument( '--name' ) ?? characterName;
const logFile = argument( '--log' );

if ( triggersFile || logFile ) {
    if ( !triggersFile || !logFile ) {
        console.log( 'Library mode needs both --triggers <file> and --log <file>.' );
        process.exit( 2 );
    }

    const data = JSON.parse( readFileSync( triggersFile, 'utf8' ) );
    const triggers = Array.isArray( data ) ? data : data.triggers ?? [];
    const phrases = triggers.flatMap( t => t.capturePhrases ?? [] ).filter( p => p?.phrase?.length > 0 );
    const lines = readFileSync( logFile, 'utf8' )
        .split( /\r?\n/ )
        .filter( l => l.length > 0 )
        .map( l => l.replace( timestampRegex, '' ) );

    const result = runLibrary( phrases, lines, libraryName );
    report( 'library', result );
    check( result.misses === 0, `library: ${result.misses} misses` );
}

console.log( `${checks - failures} of ${checks} checks passed.` );
process.exit( failures > 0 ? 1 : 0 );
