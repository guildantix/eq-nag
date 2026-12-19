/**
 * Runs the real DOMPurify with the HTML allowlist inside a hidden Electron window, because plain
 * node has no DOM. Checks that each new tag and attribute survives. Checks that script, event
 * handlers, links and urls are removed. Checks that the size guard works on real markup. Exits with
 * 0 when every check passes.
 *
 * Run from the repository root: npx electron tools/sanitize-rules-dom-check.cjs
 */
const { app, BrowserWindow, dialog } = require( 'electron' );
const os = require( 'node:os' );
const path = require( 'node:path' );

dialog.showErrorBox = () => {};
process.on( 'uncaughtException', error => {
    console.error( error );
    app.exit( 1 );
} );

const repositoryRoot = path.resolve( __dirname, '..' );
// One fixed profile folder, reused on every run, so a run never leaves a new folder behind.  Chromium
// still holds files in it after quitting, so it can't be removed reliably at the end.
app.setPath( 'userData', path.join( os.tmpdir(), 'nag-sanitize-check' ) );

const keptCases = [
    [ '<ruby>a<rp>(</rp><rt>b</rt><rp>)</rp></ruby>', [ '<ruby>', '<rt>', '<rp>' ] ],
    [ '<ruby><rb>a</rb><rtc>b</rtc></ruby>', [ '<rb>', '<rtc>' ] ],
    [ '<bdo dir="rtl">x</bdo><bdi dir="auto">y</bdi>', [ '<bdo dir="rtl">', '<bdi dir="auto">' ] ],
    [ '<kbd>a</kbd><samp>b</samp><tt>c</tt><var>d</var><q>e</q><nobr>f</nobr>g<wbr>h', [ '<kbd>', '<samp>', '<tt>', '<var>', '<q>', '<nobr>', '<wbr>' ] ],
    [ '<table><caption>c</caption><colgroup span="2"><col span="1" width="10"></colgroup><tr><td colspan="2" rowspan="2">x</td></tr><tfoot><tr><td>f</td></tr></tfoot></table>', [ '<caption>', '<colgroup span="2">', '<col span="1" width="10">', 'colspan="2"', 'rowspan="2"', '<tfoot>' ] ],
    [ '<marquee behavior="alternate" direction="up" loop="3" scrollamount="5" scrolldelay="60" truespeed bgcolor="#ff0000" hspace="4" vspace="4" width="100" height="20">x</marquee>', [ 'behavior="alternate"', 'direction="up"', 'loop="3"', 'scrollamount="5"', 'scrolldelay="60"', 'truespeed', 'bgcolor="#ff0000"', 'hspace="4"', 'vspace="4"', 'width="100"', 'height="20"' ] ],
    [ '<span style="font-size: 500em; text-shadow: 0 0 8000px red">x</span>', [ 'font-size: 500em', 'text-shadow: 0 0 8000px red' ] ],
    [ '<img src="data:image/png;base64,AAAA" width="8000" height="10">', [ 'width="8000"', 'height="10"' ] ],
];
const droppedCases = [
    [ '<marquee onstart="alert(1)" onfinish="alert(2)" onbounce="alert(3)">x</marquee>', [ 'onstart', 'onfinish', 'onbounce', 'alert' ] ],
    [ '<marquee scrollamount="javascript:alert(1)" bgcolor="url(x)" behavior="url(x)">x</marquee>', [ 'javascript', 'url(', 'scrollamount', 'bgcolor', 'behavior' ] ],
    [ '<bdo dir="javascript:alert(1)">x</bdo>', [ 'javascript', 'dir=' ] ],
    [ '<q cite="https://example.invalid/">x</q>', [ 'cite', 'example.invalid' ] ],
    [ '<td colspan="javascript:x">x</td>', [ 'javascript' ] ],
    [ '<script>alert(1)</script>x', [ 'script', 'alert' ] ],
    [ '<a href="https://example.invalid/">x</a>', [ '<a', 'href', 'example.invalid' ] ],
    [ '<svg onload="alert(1)"><circle></circle></svg>', [ 'svg', 'onload' ] ],
    [ '<span class="big" id="x" style="position: fixed; background: url(https://example.invalid/a.png)">x</span>', [ 'class', 'id=', 'position', 'url(' ] ],
    [ '<span style="font-size: 501em">x</span>', [ 'font-size' ] ],
    [ '<span style="width: 8001px">x</span>', [ 'width' ] ],
    [ '<img src="data:image/png;base64,AAAA" width="8001">', [ 'width' ] ],
    [ '<img src="https://example.invalid/a.png">', [ '<img', 'example.invalid' ] ],
];

/**
 * Sanitizes each case in the page, where DOMPurify has a DOM.
 *
 * @param {string} rootPath The repository root.
 * @param {string[]} inputs The html strings to sanitize.
 * @returns {string[]} The sanitized html strings.
 */
function sanitizeInPage( rootPath, inputs ) {
    const createDOMPurify = require( rootPath + '/node_modules/dompurify' );
    const { sanitizeConfig, checkAttribute, dropImageWithoutSource } = require( rootPath + '/src/electron/utilities/sanitize-rules.js' );
    const purifier = createDOMPurify( window );
    purifier.addHook( 'uponSanitizeAttribute', checkAttribute );
    purifier.addHook( 'afterSanitizeAttributes', dropImageWithoutSource );
    return inputs.map( input => purifier.sanitize( input, sanitizeConfig ) );
}

app.whenReady().then( async () => {
    const window = new BrowserWindow( {
        show: false,
        webPreferences: { nodeIntegration: true, contextIsolation: false },
    } );
    await window.loadURL( 'about:blank' );
    const allCases = [ ...keptCases, ...droppedCases ];
    const outputs = await window.webContents.executeJavaScript(
        `(${sanitizeInPage.toString()})( ${JSON.stringify( repositoryRoot.replace( /\\/g, '/' ) )}, ${JSON.stringify( allCases.map( entry => entry[ 0 ] ) )} )`
    );
    const problems = [];
    let checkCount = 0;
    allCases.forEach( ( entry, index ) => {
        const isKeptCase = index < keptCases.length;
        for ( const fragment of entry[ 1 ] ) {
            checkCount++;
            const isPresent = outputs[ index ].toLowerCase().includes( fragment.toLowerCase() );
            if ( isPresent !== isKeptCase ) {
                problems.push( `${isKeptCase ? 'missing' : 'still present'} "${fragment}" in: ${entry[ 0 ]} -> ${outputs[ index ]}` );
            }
        }
    } );
    problems.forEach( problem => console.error( `FAIL: ${problem}` ) );
    console.log( `sanitize-rules-dom-check: ${checkCount - problems.length} of ${checkCount} checks passed.` );
    await window.webContents.session.clearStorageData();
    await window.webContents.session.clearCache();
    window.destroy();
    process.exitCode = problems.length > 0 ? 1 : 0;
    app.quit();
} );
