const { ipcRenderer } = require( 'electron' );










/**
 * Returns the bounds, work area and size of the primary display. The call waits for the answer of
 * the main process.
 *
 * @returns {Pick<Electron.Display, 'bounds' | 'workArea' | 'size'>} The display.
 */
function getPrimaryDisplay() {
    return ipcRenderer.sendSync( 'window:primary-display:get' );
}










module.exports = { getPrimaryDisplay: getPrimaryDisplay };
