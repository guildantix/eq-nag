// Checks the output modifiers of the short codes ({S1.upper}, {N.number} etc.) and of variables
// (${Target.upper} etc.) in src/electron/utilities/string.js.
//
//   node tools/shortcode-format-check.mjs
//       Runs the cases below and prints one line per failure.  Exits with 1 if any failed.

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire( import.meta.url );
const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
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
 * Renders an output text with the sample values of this check.
 *
 * @param {string} text The output text with short codes.
 * @param {Record<string, string>} groups The captured groups.
 * @param {string} logLine The log line for the {L} code.
 * @returns {string} The rendered text.
 */
function render( text, groups, logLine = 'Soandso hits you.' ) {
    return StringUtilities.parseShortCodeValuesToLiteral( text, 'Soandso', 125, groups, logLine, '21:04:37' );
}










/**
 * The function as it was before the modifiers, to prove that texts without a dot do not change.
 *
 * @param {string} value The string literal.
 * @param {string} characterName The name of the current character.
 * @param {number} duration The duration in seconds.
 * @param {Record<string, string>} groups The named groups dictionary.
 * @param {string} logEntry The log line for the {L} code.
 * @param {string | undefined} logTime The time of the log line.
 * @returns {string} The rendered text.
 */
function renderBeforeModifiers( value, characterName, duration, groups, logEntry, logTime ) {
    if ( value ) {
        value = value.replace( /{TS}/gi, getDurationLabelForCheck( duration ) );
        value = value.replace( /{C}/gi, characterName );
        value = value.replace( /{LOGTIME}/gi, () => logTime );
        value = value.replace( /{L}/gi, () => logEntry );
        if ( groups ) {
            for ( const key of Object.keys( groups ) ) {
                if ( key.match( /^[N|S][0-9]{0,}$/gi ) ) {
                    value = value.replace( new RegExp( `{${key}}`, 'gi' ), () => groups[ key ] );
                }
            }
        }
    }

    return value;
}










/**
 * Gives the duration label of the sample duration, 125 seconds.
 *
 * @param {number} seconds The duration in seconds.
 * @returns {string} The label.
 */
function getDurationLabelForCheck( seconds ) {
    return '2m 5s ';
}










StringUtilities.setShortCodeNumberLocale( 'en-US' );
const groups = { S: 'Fire Giant', S1: 'oRc sLayer', S2: 'x', N: '1234567', N1: '-1234.5', N2: 'abc', S3: '' };

check( render( '{S.upper}', groups ) === 'FIRE GIANT', 'upper' );
check( render( '{S1.lower}', groups ) === 'orc slayer', 'lower' );
check( render( '{S1.capitalize}', groups ) === 'ORc sLayer', 'capitalize changes the first character only' );
check( render( '{S1.lower.capitalize}', groups ) === 'Orc slayer', 'chain lower then capitalize' );
check( render( '{S1.capitalize.lower}', groups ) === 'orc slayer', 'chain order is left to right' );
check( render( '{S.upper.lower.capitalize}', groups ) === 'Fire giant', 'chain of 3' );
check( render( '{S.upper.lower.capitalize.upper}', groups ) === '{S.upper.lower.capitalize.upper}', 'chain of 4 stays as typed' );
check( render( '{s1.UPPER}', groups ) === 'ORC SLAYER', 'code and modifier are not case sensitive' );
check( render( '{N.number}', groups ) === '1,234,567', 'number groups digits' );
check( render( '{N1.number}', groups ) === '-1,235', 'negative decimal rounds to no decimals' );
check( render( '{N2.number}', groups ) === 'abc', 'number leaves other text unchanged' );
check( render( '{S.number}', groups ) === 'Fire Giant', 'number leaves a name unchanged' );
check( render( '{N.number.upper}', groups ) === '1,234,567', 'number then upper' );
check( render( '{N.number}', { N: ' 1500 ' } ) === '1,500', 'number trims spaces' );
check( render( '{N.number}', { N: '-0.4' } ) === '0', 'small negative number shows 0, not -0' );
check( render( '{N.number}', { N: '2.5' } ) === '3', 'half rounds away from zero' );
check( render( '{N.number}', { N: '12345678901234567890' } ) === '12,345,678,901,234,567,890', 'more than 15 digits stays exact' );
check( render( '{N.number}', { N: '-12345678901234567890.6' } ) === '-12,345,678,901,234,567,891', 'long negative rounds exactly' );
check( render( '{N.number}', { N: '12345678901234567890.4' } ) === '12,345,678,901,234,567,890', 'long number rounds down' );
check( render( '{N.number}', { N: '123456789012345' } ) === '123,456,789,012,345', '15 digits' );
check( render( '{S9.upper}', groups ) === '{S9.upper}', 'missing group stays as typed' );
check( render( '{N.upper}', { S: 'a' } ) === '{N.upper}', 'missing N group stays as typed' );
check( render( '{S3.upper}', groups ) === '', 'empty group gives empty text' );
check( render( '{S.upper}', undefined ) === '{S.upper}', 'no groups stays as typed' );
check( render( '{C.upper}', groups ) === 'SOANDSO', '{C} upper' );
check( render( '{TS.upper}', groups ) === '2M 5S ', '{TS} upper' );
check( render( '{S.bogus}', groups ) === '{S.bogus}', 'unknown modifier stays as typed' );
check( render( '{S}.upper {S.upper}', groups ) === 'Fire Giant.upper FIRE GIANT', 'plain code followed by text' );
check( render( '{L.upper}', groups ) === '{L.upper}', '{L} takes no modifier' );
check( render( '{LOGTIME.upper}', groups ) === '{LOGTIME.upper}', '{LOGTIME} takes no modifier' );
check( render( 'a {S.upper}, {S1.lower} and {N.number}.', groups ) === 'a FIRE GIANT, orc slayer and 1,234,567.', 'several in one text' );
check( render( '{L}', groups, 'Soandso says, \'{S1.upper} {C.upper}\'' ) === 'Soandso says, \'{S1.upper} {C.upper}\'', 'text inside {L} is not expanded' );
check( render( '{S.upper} {L}', groups, 'x {S1.upper}' ) === 'FIRE GIANT x {S1.upper}', 'modifier and {L} in one text' );
check( render( '{S.upper}', { S: 'Soandso\'s `pet`' } ) === 'SOANDSO\'S `PET`', 'quote and backtick in a name' );
check( render( '{S.upper}', { S: '$& $1 $$' } ) === '$& $1 $$', 'dollar signs stay as typed' );
check( render( '{S.number}', { S: undefined } ) === '', 'undefined group gives empty text' );

StringUtilities.setShortCodeNumberLocale( 'de-DE' );
check( render( '{N.number}', groups ) === '1.234.567', 'locale de-DE' );
StringUtilities.setShortCodeNumberLocale( 'not a locale' );
check( /^1.?234.?567$/.test( render( '{N.number}', groups ) ), 'a wrong locale uses the default' );
StringUtilities.setShortCodeNumberLocale( undefined );
check( /^1.?234.?567$/.test( render( '{N.number}', groups ) ), 'no locale uses the default' );

// Texts without a dot, and texts with a dot but no modifier, give the same output as before.
const samples = [
    '', 'plain', '{S}', '{S1} hits {S2}', '{N} {n1} {C} {TS}', '{L}', '{LOGTIME} {L}', 'Soandso\'s `x`', '{S1}{S1}{S}',
    '{S.}', '{S1.}', 'a.b {S}', 'Version 1.2 {S1}', '{S}. {N}.', '{S .upper}', '{S1.upper', 'S1.upper}', '{.upper}', '$& {S}', '{TS}.',
];
for ( const sample of samples ) {
    check( render( sample, groups ) === renderBeforeModifiers( sample, 'Soandso', 125, groups, 'Soandso hits you.', '21:04:37' ),
        `unchanged output for: ${sample}` );
}

// Stored variables, condition results and named groups.
StringUtilities.setShortCodeNumberLocale( 'en-US' );
const stored = { Target: [ 'a large spider' ], Damage: [ '1234567' ], Names: [ 'Soandso', 'Someone' ], 'Pet.upper': [ 'Rex' ] };
const fromStored = text => StringUtilities.parseStoredVariablesToLiteral( text, stored );
const fromMatches = ( text, matchGroups ) => StringUtilities.parseMatchesToLiteral( text, { groups: matchGroups }, 1500 );

check( fromStored( '${Target.upper}' ) === 'A LARGE SPIDER', 'stored upper' );
check( fromStored( '${Target.upper.lower.capitalize} and ${Target}' ) === 'A large spider and a large spider', 'stored chain and plain' );
check( fromStored( '${Damage.NUMBER}' ) === '1,234,567', 'stored number' );
check( fromStored( '${Names.upper}' ) === 'SOANDSO,SOMEONE', 'several stored values' );
check( fromStored( '${Pet.upper}' ) === 'Rex', 'the exact full name wins' );
check( fromStored( '${target.upper} ${Other.upper}' ) === '${target.upper} ${Other.upper}', 'unknown name stays, names keep their case' );
check( fromStored( '${Target.bogus}' ) === '${Target.bogus}', 'unknown variable modifier stays' );
check( StringUtilities.parseConditionResultsToLiteral( '${Spell.upper}', { Spell: 'Minor Shielding' } ) === 'MINOR SHIELDING',
    'condition result upper' );
check( fromMatches( '${mob.capitalize} hits for ${amount.number}', { mob: 'a rat', amount: '2500' } ) === 'A rat hits for 2,500',
    'named groups' );
check( fromMatches( '${mob.upper}', { mob: '$& $1' } ) === '$& $1', 'dollar signs in a named group stay as typed' );
check( fromMatches( '${deltaTime.number}', {} ) === '1,500', 'deltaTime number' );
check( fromMatches( '${mob.upper}', {} ) === '${mob.upper}', 'missing named group stays' );

console.log( `${checks - failures} of ${checks} checks passed.` );
process.exit( failures > 0 ? 1 : 0 );
